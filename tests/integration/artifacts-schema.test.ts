import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  artifactCitations,
  artifactNotionExports,
  artifactProposals,
  artifactVersions,
  artifacts,
  knowledgeSources,
  personas,
  rateLimitCounters,
  runs,
  toolCalls,
} from "@/lib/server/db/schema";
import { createConversation } from "@/lib/server/repos/conversations";
import { insertSource } from "@/lib/server/repos/knowledge";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/** 011 T005: constraints from specs/011-artifacts/data-model.md. */
const SHA = "0123456789abcdef".repeat(4);

describe("artifacts schema", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
  });

  const artifact = (overrides: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    ownerId,
    personaId,
    type: "markdown" as const,
    origin: "upload" as const,
    title: "Field notes",
    ...overrides,
  });

  const version = (
    artifactId: string,
    overrides: Record<string, unknown> = {},
  ) => ({
    id: randomUUID(),
    ownerId,
    artifactId,
    version: 1,
    origin: "owner_upload" as const,
    filename: "notes.md",
    mimeType: "text/markdown",
    blobPath: `artifacts/${ownerId}/${artifactId}/v1-notes.md`,
    byteSize: 12,
    sha256: SHA,
    ...overrides,
  });

  it("accepts every artifact type and rejects an unknown type", async () => {
    for (const type of [
      "markdown",
      "pdf",
      "write_tool_file",
      "research_brief",
      "book_chapter",
    ] as const)
      await db.insert(artifacts).values(artifact({ type }));
    await expect(
      db.execute(sql`
        insert into artifacts (id, owner_id, persona_id, type, origin, title)
        values (${randomUUID()}, ${ownerId}, ${personaId}, 'nope', 'upload', 'Title')
      `),
    ).rejects.toThrow();
  });

  it("accepts every origin, including reserved skill_run, and rejects an unknown origin", async () => {
    for (const origin of [
      "chat",
      "research_run",
      "book_chapter",
      "upload",
      "owner_edit",
      "skill_run",
    ] as const)
      await db.insert(artifacts).values(artifact({ origin }));
    await expect(
      db.execute(sql`
        insert into artifacts (id, owner_id, persona_id, type, origin, title)
        values (${randomUUID()}, ${ownerId}, ${personaId}, 'markdown', 'nope', 'Title')
      `),
    ).rejects.toThrow();
  });

  it("requires a trimmed title of 1 to 200 characters", async () => {
    await db.insert(artifacts).values(artifact({ title: "x".repeat(200) }));
    await db
      .insert(artifacts)
      .values(artifact({ title: `  ${"x".repeat(200)}  ` }));
    await expect(
      db.insert(artifacts).values(artifact({ title: "   " })),
    ).rejects.toThrow();
    await expect(
      db.insert(artifacts).values(artifact({ title: "" })),
    ).rejects.toThrow();
    await expect(
      db.insert(artifacts).values(artifact({ title: "x".repeat(201) })),
    ).rejects.toThrow();
  });

  it("requires current_version >= 1", async () => {
    await db.insert(artifacts).values(artifact({ currentVersion: 2 }));
    await expect(
      db.insert(artifacts).values(artifact({ currentVersion: 0 })),
    ).rejects.toThrow();
  });

  it("allows many artifacts with a null run and only one link per owner and run", async () => {
    await db.insert(artifacts).values([artifact(), artifact()]);
    const runId = randomUUID();
    await db.insert(runs).values({
      id: runId,
      ownerId,
      personaId,
      kind: "research",
      status: "complete",
    });
    await db.insert(artifacts).values(artifact({ runId }));
    await expect(
      db.insert(artifacts).values(artifact({ runId })),
    ).rejects.toThrow();
  });

  it("sets run_id null when the run is deleted and cascades with the persona", async () => {
    const runId = randomUUID();
    await db.insert(runs).values({
      id: runId,
      ownerId,
      personaId,
      kind: "research",
      status: "complete",
    });
    const keptId = randomUUID();
    await db.insert(artifacts).values(artifact({ id: keptId, runId }));
    await db.delete(runs).where(eq(runs.id, runId));
    const [kept] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, keptId));
    expect(kept?.runId).toBeNull();

    const pid = (await createPersona(db, ownerId, { name: "Gone" })).id;
    const doomedId = randomUUID();
    await db
      .insert(artifacts)
      .values(artifact({ id: doomedId, personaId: pid }));
    await db.insert(artifactVersions).values(
      version(doomedId, {
        blobPath: `artifacts/${ownerId}/${doomedId}/v1-notes.md`,
      }),
    );
    await db.delete(personas).where(eq(personas.id, pid));
    expect(
      await db.select().from(artifacts).where(eq(artifacts.id, doomedId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(artifactVersions)
        .where(eq(artifactVersions.artifactId, doomedId)),
    ).toHaveLength(0);
  });

  it("stores reserved skill metadata only when origin is skill_run, and bounds it", async () => {
    const row = await db
      .insert(artifacts)
      .values(artifact({ origin: "upload" }))
      .returning();
    expect(row[0]?.skillRunId).toBeNull();
    expect(row[0]?.skillName).toBeNull();
    expect(row[0]?.skillVersion).toBeNull();
    await expect(
      db
        .insert(artifacts)
        .values(artifact({ origin: "upload", skillRunId: randomUUID() })),
    ).rejects.toThrow();
    await db.insert(artifacts).values(
      artifact({
        origin: "skill_run",
        skillRunId: randomUUID(),
        skillName: "n".repeat(200),
        skillVersion: "v".repeat(64),
      }),
    );
    await expect(
      db
        .insert(artifacts)
        .values(artifact({ origin: "skill_run", skillName: "n".repeat(201) })),
    ).rejects.toThrow();
    await expect(
      db
        .insert(artifacts)
        .values(
          artifact({ origin: "skill_run", skillVersion: "v".repeat(65) }),
        ),
    ).rejects.toThrow();
    await expect(
      db
        .insert(artifacts)
        .values(artifact({ origin: "skill_run", skillName: "   " })),
    ).rejects.toThrow();
  });

  it("checks version number, origin, filename, size, sha256, summary, and uniqueness", async () => {
    const artifactId = randomUUID();
    await db.insert(artifacts).values(artifact({ id: artifactId }));
    let n = 1;
    for (const origin of [
      "persona_proposal",
      "owner_save",
      "owner_upload",
      "owner_edit",
      "research_brief",
      "book_chapter",
      "write_tool",
      "restore",
    ] as const) {
      await db.insert(artifactVersions).values(
        version(artifactId, {
          version: n,
          origin,
          blobPath: `artifacts/${ownerId}/${artifactId}/v${n}-notes.md`,
          summary: n === 1 ? "s".repeat(500) : null,
        }),
      );
      n += 1;
    }
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 1,
          blobPath: `artifacts/${ownerId}/${artifactId}/v1-again.md`,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 0,
          blobPath: `artifacts/${ownerId}/${artifactId}/v0-notes.md`,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 9,
          filename: "",
          blobPath: `artifacts/${ownerId}/${artifactId}/v9-notes.md`,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 10,
          filename: "f".repeat(201),
          blobPath: `artifacts/${ownerId}/${artifactId}/v10-notes.md`,
        }),
      ),
    ).rejects.toThrow();
    await db.insert(artifactVersions).values(
      version(artifactId, {
        version: 20,
        filename: "f".repeat(200),
        blobPath: `artifacts/${ownerId}/${artifactId}/v20-notes.md`,
      }),
    );
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 11,
          byteSize: -1,
          blobPath: `artifacts/${ownerId}/${artifactId}/v11-notes.md`,
        }),
      ),
    ).rejects.toThrow();
    await db.insert(artifactVersions).values(
      version(artifactId, {
        version: 21,
        byteSize: 0,
        blobPath: `artifacts/${ownerId}/${artifactId}/v21-notes.md`,
      }),
    );
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 12,
          sha256: "g".repeat(64),
          blobPath: `artifacts/${ownerId}/${artifactId}/v12-notes.md`,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 13,
          sha256: "a".repeat(63),
          blobPath: `artifacts/${ownerId}/${artifactId}/v13-notes.md`,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactVersions).values(
        version(artifactId, {
          version: 22,
          summary: "s".repeat(501),
          blobPath: `artifacts/${ownerId}/${artifactId}/v22-notes.md`,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`
        insert into artifact_versions (
          id, owner_id, artifact_id, version, origin, filename, mime_type,
          blob_path, byte_size, sha256
        ) values (
          ${randomUUID()}, ${ownerId}, ${artifactId}, 30, 'nope', 'a.md',
          'text/markdown', ${`artifacts/${ownerId}/${artifactId}/v30-a.md`},
          1, ${SHA}
        )
      `),
    ).rejects.toThrow();
  });

  it("snapshots citations with unique markers and keeps them when the source or tool call goes", async () => {
    const artifactId = randomUUID();
    await db.insert(artifacts).values(artifact({ id: artifactId }));
    const versionId = randomUUID();
    await db
      .insert(artifactVersions)
      .values(version(artifactId, { id: versionId }));
    const source = await insertSource(db, ownerId, {
      personaId,
      kind: "text",
      title: "Log",
      blobPath: `knowledge/${ownerId}/${personaId}/${randomUUID()}-log.txt`,
    });
    const conversation = await createConversation(db, ownerId, personaId);
    const toolCallId = randomUUID();
    await db.insert(toolCalls).values({
      id: toolCallId,
      ownerId,
      conversationId: conversation.id,
      messageId: randomUUID(),
      personaId,
      toolId: "synthetic-tool",
      args: {},
      argsHash: "hash",
      status: "completed",
    });
    const base = {
      ownerId,
      artifactVersionId: versionId,
      kind: "passage" as const,
      sourceTitle: "Log",
      sourceKind: "text",
      passage: "The lamp was relit.",
      contextBefore: "c".repeat(600),
      contextAfter: "d".repeat(600),
    };
    const citedId = randomUUID();
    await db.insert(artifactCitations).values({
      ...base,
      id: citedId,
      n: "1",
      sourceId: source.id,
      sourceVersion: 1,
      toolCallId,
    });
    await db.insert(artifactCitations).values({
      ...base,
      id: randomUUID(),
      n: "T1",
      kind: "tool_result",
    });
    await expect(
      db
        .insert(artifactCitations)
        .values({ ...base, id: randomUUID(), n: "1" }),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactCitations).values({
        ...base,
        id: randomUUID(),
        n: "2",
        contextBefore: "c".repeat(601),
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactCitations).values({
        ...base,
        id: randomUUID(),
        n: "3",
        passage: null as unknown as string,
      }),
    ).rejects.toThrow();

    await db.delete(knowledgeSources).where(eq(knowledgeSources.id, source.id));
    await db.delete(toolCalls).where(eq(toolCalls.id, toolCallId));
    const [kept] = await db
      .select()
      .from(artifactCitations)
      .where(eq(artifactCitations.id, citedId));
    expect(kept?.sourceId).toBeNull();
    expect(kept?.toolCallId).toBeNull();
    expect(kept?.passage).toBe("The lamp was relit.");
  });

  it("checks proposal action, summary, title, and decided timestamp", async () => {
    const conversation = await createConversation(db, ownerId, personaId);
    const targetId = randomUUID();
    await db
      .insert(artifacts)
      .values(artifact({ id: targetId, title: "Target" }));
    const base = {
      ownerId,
      personaId,
      conversationId: conversation.id,
      messageId: randomUUID(),
      type: "markdown" as const,
      title: "Proposed notes",
      mimeType: "text/markdown",
      contentHash: SHA,
      byteSize: 4,
    };
    await db.insert(artifactProposals).values({
      ...base,
      id: randomUUID(),
      action: "create",
      contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
      summary: "s".repeat(500),
    });
    await expect(
      db.insert(artifactProposals).values({
        ...base,
        id: randomUUID(),
        action: "create",
        targetArtifactId: targetId,
        contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactProposals).values({
        ...base,
        id: randomUUID(),
        action: "revise",
        contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
      }),
    ).rejects.toThrow();
    await db.insert(artifactProposals).values({
      ...base,
      id: randomUUID(),
      action: "revise",
      targetArtifactId: targetId,
      baseVersion: 1,
      contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
    });
    await expect(
      db.insert(artifactProposals).values({
        ...base,
        id: randomUUID(),
        action: "create",
        summary: "s".repeat(501),
        contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactProposals).values({
        ...base,
        id: randomUUID(),
        action: "create",
        title: "   ",
        contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactProposals).values({
        ...base,
        id: randomUUID(),
        action: "create",
        status: "approved",
        contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
      }),
    ).rejects.toThrow();
    await db.insert(artifactProposals).values({
      ...base,
      id: randomUUID(),
      action: "create",
      status: "declined",
      decidedAt: new Date(),
      contentBlobPath: `artifact-proposals/${ownerId}/${randomUUID()}.txt`,
    });
    await expect(
      db.execute(sql`
        insert into artifact_proposals (
          id, owner_id, persona_id, conversation_id, message_id, action, type,
          title, mime_type, content_blob_path, content_hash, byte_size, status
        ) values (
          ${randomUUID()}, ${ownerId}, ${personaId}, ${conversation.id},
          ${randomUUID()}, 'create', 'markdown', 'Title', 'text/markdown',
          ${`artifact-proposals/${ownerId}/${randomUUID()}.txt`}, ${SHA}, 1, 'nope'
        )
      `),
    ).rejects.toThrow();
  });

  it("checks Notion export status, created page, and https-only page url", async () => {
    const artifactId = randomUUID();
    await db
      .insert(artifacts)
      .values(artifact({ id: artifactId, title: "Export me" }));
    const base = {
      ownerId,
      personaId,
      artifactId,
      artifactVersion: 1,
      origin: "owner" as const,
      title: "Export me",
      contentHash: SHA,
    };
    await db.insert(artifactNotionExports).values({
      ...base,
      id: randomUUID(),
      contentBlobPath: `notion-exports/${ownerId}/${randomUUID()}.md`,
      status: "prepared",
    });
    await db.insert(artifactNotionExports).values({
      ...base,
      id: randomUUID(),
      contentBlobPath: `notion-exports/${ownerId}/${randomUUID()}.md`,
      status: "created",
      createdPageId: "page-1",
      createdPageUrl: "https://example.test/pages/page-1",
    });
    await expect(
      db.insert(artifactNotionExports).values({
        ...base,
        id: randomUUID(),
        contentBlobPath: `notion-exports/${ownerId}/${randomUUID()}.md`,
        status: "created",
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactNotionExports).values({
        ...base,
        id: randomUUID(),
        contentBlobPath: `notion-exports/${ownerId}/${randomUUID()}.md`,
        status: "prepared",
        createdPageUrl: "http://example.test/pages/page-1",
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(artifactNotionExports).values({
        ...base,
        id: randomUUID(),
        contentBlobPath: `notion-exports/${ownerId}/${randomUUID()}.md`,
        status: "prepared",
        title: "   ",
      }),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`
        insert into artifact_notion_exports (
          id, owner_id, persona_id, title, content_blob_path, content_hash,
          status, origin
        ) values (
          ${randomUUID()}, ${ownerId}, ${personaId}, 'Title',
          ${`notion-exports/${ownerId}/${randomUUID()}.md`}, ${SHA}, 'nope', 'owner'
        )
      `),
    ).rejects.toThrow();
  });

  it("accepts the artifact_upload rate action and rejects an unknown action", async () => {
    await db.insert(rateLimitCounters).values({
      ownerId,
      action: "artifact_upload",
      windowStart: new Date("2026-11-21T00:00:00Z"),
      count: 1,
    });
    await expect(
      db.insert(rateLimitCounters).values({
        ownerId,
        action: "artifact_nonsense",
        windowStart: new Date("2026-11-21T00:00:00Z"),
        count: 1,
      }),
    ).rejects.toThrow();
  });
});

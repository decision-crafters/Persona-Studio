import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  artifactCitations,
  artifacts,
  artifactVersions,
  citations,
  researchBriefs,
  researchCitations,
  researchRuns,
  runs,
} from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import {
  compareArtifactVersions,
  createArtifactVersion,
  getArtifactDetail,
  saveReplyAsArtifact,
  saveResearchBriefAsArtifact,
} from "@/lib/server/artifacts/service";
import { deleteResearchRun } from "@/lib/server/runs/research/history";
import {
  createConversation,
  upsertMessage,
} from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/** 011 T040 (US4, FR-012, FR-013): briefs, replies, and the 008 chapter hook. */
describe("saving briefs, replies, and book chapters", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  const blob = memoryBlobStore();

  beforeAll(async () => {
    setBlobStoreForTests(blob);
    db = await getDb();
    ownerId = await seedUser();
  });

  it("snapshots a research brief once, and keeps it after the run is deleted", async () => {
    const personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
    const runId = randomUUID();
    const question = "When was the lamp at Cape Wren relit?";
    const brief = "The keeper relit the lamp after the storm [1].";
    await db.insert(runs).values({
      id: runId,
      ownerId,
      personaId,
      kind: "research",
      status: "complete",
    });
    await db.insert(researchRuns).values({
      runId,
      ownerId,
      question,
      searchGrant: "auto",
    });
    await db.insert(researchBriefs).values({
      runId,
      ownerId,
      text: brief,
      grounded: true,
    });
    await db.insert(researchCitations).values({
      id: randomUUID(),
      ownerId,
      runId,
      n: "1",
      sourceTitle: "Cape Wren log",
      url: "https://example.com/cape-wren-log",
      location: "p. 1",
      passage: "The keeper relit the lamp after the storm.",
      contextBefore: "The storm passed.",
      contextAfter: "The watch resumed.",
    });

    const first = await saveResearchBriefAsArtifact(db, ownerId, { runId });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data).toMatchObject({ version: 1, alreadyLinked: false });
    const second = await saveResearchBriefAsArtifact(db, ownerId, { runId });
    expect(second).toMatchObject({
      ok: true,
      data: {
        artifactId: first.data.artifactId,
        version: 1,
        alreadyLinked: true,
      },
    });
    expect(
      await db.select().from(artifacts).where(eq(artifacts.runId, runId)),
    ).toHaveLength(1);

    const [artifact] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, first.data.artifactId));
    expect(artifact).toMatchObject({
      type: "research_brief",
      origin: "research_run",
      runId,
      personaId,
      skillRunId: null,
      skillName: null,
      skillVersion: null,
    });
    const [version] = await db
      .select()
      .from(artifactVersions)
      .where(eq(artifactVersions.artifactId, artifact.id));
    expect(version.origin).toBe("research_brief");
    const stored = await blob.get(version.blobPath);
    const text = new TextDecoder().decode(stored?.bytes);
    expect(text).toBe(`# ${question}\n\n${brief}`);
    const cited = await db
      .select()
      .from(artifactCitations)
      .where(eq(artifactCitations.artifactVersionId, version.id));
    expect(cited).toMatchObject([
      {
        n: "1",
        kind: "passage",
        sourceTitle: "Cape Wren log",
        sourceLink: "https://example.com/cape-wren-log",
        passage: "The keeper relit the lamp after the storm.",
      },
    ]);

    // A quoted web page isn't in the persona's knowledge: it wasn't removed from it, and
    // the page may have changed since, so it isn't "active" either.
    const detail = await getArtifactDetail(db, ownerId, {
      artifactId: first.data.artifactId,
    });
    expect(detail.ok && detail.data.citations.map((c) => c.status)).toEqual([
      "captured",
    ]);

    const other = await saveResearchBriefAsArtifact(
      db,
      await seedUser("Other owner"),
      { runId },
    );
    expect(other).toMatchObject({ ok: false, error: { code: "not_found" } });

    const removed = await deleteResearchRun(db, ownerId, {
      runId,
      confirm: true,
    });
    expect(removed.ok).toBe(true);
    const [kept] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, artifact.id));
    expect(kept.runId).toBeNull();
    expect(await blob.get(version.blobPath)).toBeTruthy();
    expect(
      await db
        .select()
        .from(artifactCitations)
        .where(eq(artifactCitations.artifactVersionId, version.id)),
    ).toHaveLength(1);
    expect(await db.select().from(runs).where(eq(runs.id, runId))).toHaveLength(
      0,
    );
  });

  it("snapshots an assistant reply and its citations", async () => {
    const personaId = (await createPersona(db, ownerId, { name: "Bea" })).id;
    const otherId = (await createPersona(db, ownerId, { name: "Cy" })).id;
    const conversation = await createConversation(db, ownerId, personaId);
    const messageId = randomUUID();
    const reply = "The keeper relit the lamp [1].";
    await upsertMessage(db, ownerId, conversation.id, {
      id: messageId,
      role: "assistant",
      parts: [{ type: "text", text: reply }],
    });
    await db.insert(citations).values({
      id: randomUUID(),
      ownerId,
      messageId,
      n: "1",
      kind: "passage",
      sourceTitle: "Harbor log",
      sourceKind: "note",
      location: "line 4",
      passage: "The keeper relit the lamp.",
      contextBefore: "After the storm",
      contextAfter: "The watch resumed",
    });

    const saved = await saveReplyAsArtifact(db, ownerId, {
      personaId,
      messageId,
    });
    expect(saved).toMatchObject({
      ok: true,
      data: { version: 1 },
    });
    if (!saved.ok) return;
    const [artifact] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, saved.data.artifactId));
    expect(artifact).toMatchObject({
      type: "markdown",
      origin: "chat",
      originRef: messageId,
      personaId,
      title: "The keeper relit the lamp [1].",
    });
    const [version] = await db
      .select()
      .from(artifactVersions)
      .where(eq(artifactVersions.artifactId, artifact.id));
    expect(version.origin).toBe("owner_save");
    const stored = await blob.get(version.blobPath);
    expect(new TextDecoder().decode(stored?.bytes)).toBe(reply);
    const cited = await db
      .select()
      .from(artifactCitations)
      .where(eq(artifactCitations.artifactVersionId, version.id));
    expect(cited[0]).toMatchObject({
      n: "1",
      sourceTitle: "Harbor log",
      sourceKind: "note",
      passage: "The keeper relit the lamp.",
      contextBefore: "After the storm",
    });
    const wrong = await saveReplyAsArtifact(db, ownerId, {
      personaId: otherId,
      messageId,
    });
    expect(wrong).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("round-trips a book chapter through a new version and a compare", async () => {
    const personaId = (await createPersona(db, ownerId, { name: "Dee" })).id;
    const created = await createArtifactVersion(db, ownerId, {
      personaId,
      type: "book_chapter",
      origin: "book_chapter",
      originRef: "chapter:1",
      title: "The lamp",
      content: "The lamp was dark.",
      versionOrigin: "book_chapter",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const revised = await createArtifactVersion(db, ownerId, {
      personaId,
      artifactId: created.data.artifactId,
      type: "book_chapter",
      origin: "book_chapter",
      originRef: "chapter:1",
      title: "The lamp",
      content: "The lamp was relit in 1923.",
      versionOrigin: "book_chapter",
    });
    expect(revised).toMatchObject({
      ok: true,
      data: { artifactId: created.data.artifactId, version: 2 },
    });
    const [artifact] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, created.data.artifactId));
    expect(artifact).toMatchObject({
      type: "book_chapter",
      origin: "book_chapter",
      originRef: "chapter:1",
      currentVersion: 2,
      skillRunId: null,
    });
    const versions = await db
      .select()
      .from(artifactVersions)
      .where(eq(artifactVersions.artifactId, artifact.id));
    expect(versions.map((version) => version.origin).sort()).toEqual([
      "book_chapter",
      "book_chapter",
    ]);
    const diff = await compareArtifactVersions(db, ownerId, {
      artifactId: artifact.id,
      leftVersion: 1,
      rightVersion: 2,
    });
    expect(diff.ok).toBe(true);
    if (!diff.ok) return;
    expect(diff.data.mode).toBe("text");
    expect(
      diff.data.lines?.some(
        (line) => line.kind === "add" && line.text.includes("1923"),
      ),
    ).toBe(true);
  });
});

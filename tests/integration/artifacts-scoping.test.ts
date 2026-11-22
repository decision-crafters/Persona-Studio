import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import {
  artifactNotionExportBlobPath,
  artifactProposalBlobPath,
  artifactVersionBlobPath,
} from "@/lib/server/blob";
import { getDb } from "@/lib/server/db/client";
import { artifactProposals, artifacts } from "@/lib/server/db/schema";
import {
  appendArtifactVersion,
  claimArtifactProposal,
  claimNotionExport,
  collectArtifactBlobPaths,
  collectPersonaArtifactBlobPaths,
  getArtifact,
  insertArtifact,
  insertArtifactProposal,
  listArtifacts,
  prepareNotionExport,
} from "@/lib/server/repos/artifacts";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import { insertToolSource } from "@/lib/server/repos/tools";
import { seedUser } from "./helpers";

/** 011 T006: every artifacts repo method is owner-scoped (AR6). */
const SHA = "0123456789abcdef".repeat(4);

describe("artifacts repository scoping", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerA: string;
  let ownerB: string;
  let personaA: string;
  let personaA2: string;
  let personaB: string;

  beforeAll(async () => {
    db = await getDb();
    ownerA = await seedUser("Owner A");
    ownerB = await seedUser("Owner B");
    personaA = (await createPersona(db, ownerA, { name: "Ada" })).id;
    personaA2 = (await createPersona(db, ownerA, { name: "Bea" })).id;
    personaB = (await createPersona(db, ownerB, { name: "Cy" })).id;
  });

  const versionInput = {
    origin: "owner_upload" as const,
    filename: "notes.md",
    mimeType: "text/markdown",
    byteSize: 11,
    sha256: SHA,
    citations: [
      {
        n: "1",
        kind: "passage" as const,
        sourceTitle: "Synthetic log",
        sourceKind: "text",
        passage: "The lamp was relit.",
      },
    ],
  };

  it("builds private blob paths with safe names", () => {
    expect(artifactVersionBlobPath(ownerA, "art", 2, "My Notes.md")).toBe(
      `artifacts/${ownerA}/art/v2-My-Notes.md`,
    );
    expect(artifactProposalBlobPath(ownerA, "prop")).toBe(
      `artifact-proposals/${ownerA}/prop.txt`,
    );
    expect(artifactNotionExportBlobPath(ownerA, "exp")).toBe(
      `notion-exports/${ownerA}/exp.md`,
    );
    expect(artifactVersionBlobPath(ownerA, "art", 1, "///")).toBe(
      `artifacts/${ownerA}/art/v1-file`,
    );
  });

  it("hides another owner's artifacts and a mismatched persona", async () => {
    const created = await insertArtifact(db, ownerA, {
      personaId: personaA,
      type: "markdown",
      origin: "upload",
      title: "Keeper notes",
      version: versionInput,
    });
    expect(created).not.toBeNull();
    expect(created!.artifact.skillRunId).toBeNull();
    expect(created!.artifact.skillName).toBeNull();
    expect(created!.artifact.skillVersion).toBeNull();
    expect(created!.artifact.currentVersion).toBe(1);
    expect(created!.version.version).toBe(1);
    expect(created!.version.blobPath).toBe(
      artifactVersionBlobPath(ownerA, created!.artifact.id, 1, "notes.md"),
    );

    expect(
      await insertArtifact(db, ownerA, {
        personaId: personaB,
        type: "markdown",
        origin: "upload",
        title: "Should not save",
        version: versionInput,
      }),
    ).toBeNull();

    const own = await listArtifacts(db, ownerA, {
      personaId: personaA,
      type: "markdown",
    });
    expect(own.items.map((row) => row.id)).toContain(created!.artifact.id);
    const other = await listArtifacts(db, ownerB, { personaId: personaA });
    expect(other.items).toEqual([]);
    const wrongPersona = await getArtifact(db, ownerA, created!.artifact.id, {
      personaId: personaA2,
    });
    expect(wrongPersona).toBeNull();
    const hidden = await getArtifact(db, ownerB, created!.artifact.id);
    expect(hidden).toBeNull();
    const visible = await getArtifact(db, ownerA, created!.artifact.id, {
      personaId: personaA,
    });
    expect(visible?.version.version).toBe(1);
    expect(visible?.citations.map((c) => c.passage)).toEqual([
      "The lamp was relit.",
    ]);

    expect(
      await appendArtifactVersion(db, ownerB, created!.artifact.id, {
        ...versionInput,
        filename: "stolen.md",
      }),
    ).toBeNull();
    expect(
      await appendArtifactVersion(db, ownerA, created!.artifact.id, {
        ...versionInput,
        personaId: personaA2,
        filename: "wrong-persona.md",
        citations: [
          {
            n: "9",
            kind: "passage",
            sourceTitle: "No",
            sourceKind: "text",
            passage: "nope",
          },
        ],
      }),
    ).toBeNull();

    const next = await appendArtifactVersion(db, ownerA, created!.artifact.id, {
      ...versionInput,
      personaId: personaA,
      filename: "notes-v2.md",
      origin: "owner_edit",
      citations: [
        {
          n: "2",
          kind: "passage",
          sourceTitle: "Synthetic log",
          sourceKind: "text",
          passage: "A second reading.",
        },
      ],
    });
    expect(next?.artifact.currentVersion).toBe(2);
    expect(next?.version.version).toBe(2);
    expect(next?.version.blobPath).toBe(
      artifactVersionBlobPath(ownerA, created!.artifact.id, 2, "notes-v2.md"),
    );
    const v1 = await getArtifact(db, ownerA, created!.artifact.id, {
      version: 1,
    });
    expect(v1?.citations.map((c) => c.n)).toEqual(["1"]);
    const v2 = await getArtifact(db, ownerA, created!.artifact.id);
    expect(v2?.version.version).toBe(2);
    expect(v2?.citations.map((c) => c.passage)).toEqual(["A second reading."]);
  });

  it("pages by persona and type without crossing owners", async () => {
    const personaId = (await createPersona(db, ownerA, { name: "Page" })).id;
    const specs = [
      {
        type: "markdown" as const,
        at: "2026-03-01T00:00:00.000Z",
        title: "Page 0",
      },
      { type: "pdf" as const, at: "2026-03-02T00:00:00.000Z", title: "Page 1" },
      {
        type: "markdown" as const,
        at: "2026-03-03T00:00:00.000Z",
        title: "Page 2",
      },
    ];
    const ids: string[] = [];
    for (const spec of specs) {
      const row = await insertArtifact(db, ownerA, {
        personaId,
        type: spec.type,
        origin: "upload",
        title: spec.title,
        version: {
          ...versionInput,
          filename: spec.type === "pdf" ? "page.pdf" : "page.md",
          mimeType: spec.type === "pdf" ? "application/pdf" : "text/markdown",
          citations: [],
        },
      });
      ids.push(row!.artifact.id);
      await db
        .update(artifacts)
        .set({ updatedAt: new Date(spec.at) })
        .where(eq(artifacts.id, row!.artifact.id));
    }
    const markdown = await listArtifacts(db, ownerA, {
      personaId,
      type: "markdown",
    });
    expect(markdown.items).toHaveLength(2);
    expect(markdown.items.every((row) => row.type === "markdown")).toBe(true);
    const page = await listArtifacts(db, ownerA, { personaId, limit: 2 });
    expect(page.items.map((row) => row.id)).toEqual([ids[2], ids[1]]);
    expect(page.nextCursor).not.toBeNull();
    const rest = await listArtifacts(db, ownerA, {
      personaId,
      limit: 2,
      cursor: page.nextCursor!,
    });
    expect(rest.items.map((row) => row.id)).toEqual([ids[0]]);
    expect(rest.nextCursor).toBeNull();
    expect(await listArtifacts(db, ownerB, { personaId })).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("claims a proposal once for its owner and persona only", async () => {
    const conversation = await createConversation(db, ownerA, personaA);
    const target = await insertArtifact(db, ownerA, {
      personaId: personaA,
      type: "markdown",
      origin: "chat",
      title: "Draft",
      version: { ...versionInput, citations: [] },
    });
    expect(
      await insertArtifactProposal(db, ownerA, {
        personaId: personaB,
        conversationId: conversation.id,
        messageId: randomUUID(),
        action: "create",
        type: "markdown",
        title: "Cross owner",
        mimeType: "text/markdown",
        contentHash: SHA,
        byteSize: 3,
      }),
    ).toBeNull();
    const otherPersona = await insertArtifact(db, ownerA, {
      personaId: personaA2,
      type: "markdown",
      origin: "chat",
      title: "Bea's draft",
      version: { ...versionInput, citations: [] },
    });
    expect(
      await insertArtifactProposal(db, ownerA, {
        personaId: personaA,
        conversationId: conversation.id,
        messageId: randomUUID(),
        action: "revise",
        targetArtifactId: otherPersona!.artifact.id,
        baseVersion: 1,
        type: "markdown",
        title: "Wrong persona target",
        mimeType: "text/markdown",
        contentHash: SHA,
        byteSize: 3,
      }),
    ).toBeNull();

    const proposal = await insertArtifactProposal(db, ownerA, {
      personaId: personaA,
      conversationId: conversation.id,
      messageId: randomUUID(),
      action: "revise",
      targetArtifactId: target!.artifact.id,
      baseVersion: 1,
      type: "markdown",
      title: "Revise the draft",
      mimeType: "text/markdown",
      contentHash: SHA,
      byteSize: 3,
    });
    expect(proposal?.status).toBe("proposed");
    expect(proposal?.contentBlobPath).toBe(
      artifactProposalBlobPath(ownerA, proposal!.id),
    );

    expect(
      await claimArtifactProposal(db, ownerB, proposal!.id, "approve"),
    ).toEqual({ ok: false, reason: "not_found", row: null });
    expect(
      await claimArtifactProposal(db, ownerA, proposal!.id, "approve", {
        personaId: personaA2,
      }),
    ).toEqual({ ok: false, reason: "persona_mismatch", row: null });
    const [still] = await db
      .select()
      .from(artifactProposals)
      .where(eq(artifactProposals.id, proposal!.id));
    expect(still?.status).toBe("proposed");

    const claimed = await claimArtifactProposal(
      db,
      ownerA,
      proposal!.id,
      "approve",
      { personaId: personaA },
    );
    expect(claimed.ok).toBe(true);
    if (claimed.ok) expect(claimed.row.status).toBe("approved");
    const again = await claimArtifactProposal(
      db,
      ownerA,
      proposal!.id,
      "decline",
    );
    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.reason).toBe("conflict");
      expect(again.row?.status).toBe("approved");
    }
  });

  it("prepares and claims a Notion export for the artifact's persona only", async () => {
    const created = await insertArtifact(db, ownerA, {
      personaId: personaA,
      type: "markdown",
      origin: "owner_edit",
      title: "Export source",
      version: { ...versionInput, citations: [] },
    });
    const sourceA = await insertToolSource(db, ownerA, {
      personaId: personaA,
      name: "Notes",
      url: "https://example.test/mcp",
      transport: "http",
    });
    const sourceB = await insertToolSource(db, ownerB, {
      personaId: personaB,
      name: "Other notes",
      url: "https://example.test/other-mcp",
      transport: "http",
    });
    expect(
      await prepareNotionExport(db, ownerA, {
        personaId: personaA,
        artifactId: created!.artifact.id,
        artifactVersion: 1,
        toolSourceId: sourceB.id,
        origin: "owner",
        title: "Export source",
        contentHash: SHA,
      }),
    ).toBeNull();
    expect(
      await prepareNotionExport(db, ownerB, {
        personaId: personaB,
        artifactId: created!.artifact.id,
        artifactVersion: 1,
        toolSourceId: sourceB.id,
        origin: "owner",
        title: "Export source",
        contentHash: SHA,
      }),
    ).toBeNull();
    const prepared = await prepareNotionExport(db, ownerA, {
      personaId: personaA,
      artifactId: created!.artifact.id,
      artifactVersion: 1,
      toolSourceId: sourceA.id,
      origin: "owner",
      title: "Export source",
      contentHash: SHA,
    });
    expect(prepared?.status).toBe("prepared");
    expect(prepared?.contentBlobPath).toBe(
      artifactNotionExportBlobPath(ownerA, prepared!.id),
    );

    expect(await claimNotionExport(db, ownerB, prepared!.id)).toEqual({
      ok: false,
      reason: "not_found",
      row: null,
    });
    expect(
      await claimNotionExport(db, ownerA, prepared!.id, {
        personaId: personaA2,
      }),
    ).toEqual({ ok: false, reason: "persona_mismatch", row: null });
    const claimed = await claimNotionExport(db, ownerA, prepared!.id, {
      personaId: personaA,
    });
    expect(claimed.ok).toBe(true);
    if (claimed.ok) expect(claimed.row.status).toBe("creating");
    const again = await claimNotionExport(db, ownerA, prepared!.id);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.reason).toBe("conflict");

    const paths = await collectArtifactBlobPaths(
      db,
      ownerA,
      created!.artifact.id,
    );
    expect(paths).toEqual(
      expect.arrayContaining([
        created!.version.blobPath,
        prepared!.contentBlobPath,
      ]),
    );
    expect(
      await collectArtifactBlobPaths(db, ownerB, created!.artifact.id),
    ).toEqual([]);
    expect(
      await collectArtifactBlobPaths(db, ownerA, created!.artifact.id, {
        personaId: personaA2,
      }),
    ).toEqual([]);
    const personaPaths = await collectPersonaArtifactBlobPaths(
      db,
      ownerA,
      personaA,
    );
    expect(personaPaths).toEqual(
      expect.arrayContaining([
        created!.version.blobPath,
        prepared!.contentBlobPath,
      ]),
    );
    expect(await collectPersonaArtifactBlobPaths(db, ownerA, personaB)).toEqual(
      [],
    );
    expect(await collectPersonaArtifactBlobPaths(db, ownerB, personaA)).toEqual(
      [],
    );
  });
});

import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { knowledgeSources } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import {
  createOwnerMarkdown,
  getArtifactDetail,
  listArtifacts,
} from "@/lib/server/artifacts/service";
import { markSourceDeleted } from "@/lib/server/repos/knowledge";
import { createPersona } from "@/lib/server/repos/personas";
import { insertSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import { seedUser } from "./helpers";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

process.env.EMBEDDING_MODEL = "none";

/** 011 T012: list, detail, citation survival, and the per-persona cap. */
describe("artifacts service", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let ada: string;
  let bea: string;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser();
    ada = (await createPersona(db, ownerId, { name: "Ada" })).id;
    bea = (await createPersona(db, ownerId, { name: "Bea" })).id;
  });

  it("lists by persona and type and opens a version", async () => {
    const note = await createOwnerMarkdown(db, ownerId, {
      personaId: ada,
      title: "Field notes",
      content: "A synthetic note about a lamp.",
    });
    expect(note.ok).toBe(true);
    const pdfBytes = await readFile("tests/fixtures/synthetic.pdf");
    const { createArtifactFromUpload } =
      await import("@/lib/server/artifacts/service");
    const pathname = `artifacts/${ownerId}/${bea}/${randomUUID()}-synthetic.pdf`;
    const blob = memoryBlobStore();
    const current = (await import("@/lib/server/blob")).getBlobStore();
    await current.put(pathname, pdfBytes, "application/pdf");
    const pdf = await createArtifactFromUpload(db, ownerId, {
      personaId: bea,
      blobPathname: pathname,
      title: "Scan",
      filename: "synthetic.pdf",
      contentType: "application/pdf",
      size: pdfBytes.byteLength,
    });
    expect(pdf.ok).toBe(true);
    void blob;

    const adas = await listArtifacts(db, ownerId, {
      personaId: ada,
      type: "markdown",
    });
    expect(adas.ok).toBe(true);
    if (adas.ok) {
      expect(adas.data.artifacts.map((row) => row.title)).toContain(
        "Field notes",
      );
      expect(adas.data.artifacts.every((row) => row.personaId === ada)).toBe(
        true,
      );
      expect(
        adas.data.artifacts.every((row) => row.personaName === "Ada"),
      ).toBe(true);
    }
    const pdfs = await listArtifacts(db, ownerId, { type: "pdf" });
    expect(
      pdfs.ok && pdfs.data.artifacts.some((row) => row.title === "Scan"),
    ).toBe(true);

    if (!note.ok) return;
    const edited = await (
      await import("@/lib/server/artifacts/service")
    ).createArtifactTextVersion(db, ownerId, {
      artifactId: note.data.artifactId,
      content: "A second reading of the lamp.",
    });
    expect(edited.ok && edited.data.version).toBe(2);
    const v1 = await getArtifactDetail(db, ownerId, {
      artifactId: note.data.artifactId,
      version: 1,
    });
    expect(v1.ok && v1.data.textContent).toContain("synthetic note");
    expect(v1.ok && v1.data.version.version).toBe(1);
  });

  it("keeps a citation passage and marks the source removed", async () => {
    const blobPath = `knowledge/${ownerId}/${ada}/${randomUUID()}-lighthouse.txt`;
    await (
      await import("@/lib/server/blob")
    )
      .getBlobStore()
      .put(
        blobPath,
        await readFile("tests/fixtures/lighthouse.txt"),
        "text/plain",
      );
    const source = await insertSource(db, ownerId, {
      personaId: ada,
      kind: "text",
      title: "Lighthouse log",
      blobPath,
    });
    await ingestSource(db, {
      v: 1,
      ownerId,
      personaId: ada,
      sourceId: source.id,
      sourceVersion: 1,
      reason: "upload",
    });
    const note = await createOwnerMarkdown(db, ownerId, {
      personaId: ada,
      title: "Cited note",
      content: "The lamp was relit.",
      sourceId: source.id,
    });
    expect(note.ok).toBe(true);
    if (!note.ok) return;
    const before = await getArtifactDetail(db, ownerId, {
      artifactId: note.data.artifactId,
    });
    expect(before.ok && before.data.citations[0]?.status).toBe("current");
    expect(
      before.ok && before.data.citations[0]?.passage.length,
    ).toBeGreaterThan(0);
    await markSourceDeleted(db, ownerId, source.id);
    const after = await getArtifactDetail(db, ownerId, {
      artifactId: note.data.artifactId,
    });
    expect(after.ok && after.data.citations[0]?.status).toBe("removed");
    expect(after.ok && after.data.citations[0]?.passage).toBe(
      before.ok ? before.data.citations[0]?.passage : "",
    );
    const [row] = await db
      .select()
      .from(knowledgeSources)
      .where(eq(knowledgeSources.id, source.id));
    expect(row?.status).toBe("deleted");
  });

  it("refuses a new artifact past ARTIFACT_MAX_PER_PERSONA", async () => {
    vi.stubEnv("ARTIFACT_MAX_PER_PERSONA", "1");
    const personaId = (await createPersona(db, ownerId, { name: "Cap" })).id;
    const first = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Only one",
      content: "First note.",
    });
    expect(first.ok).toBe(true);
    const second = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Too many",
      content: "Second note.",
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("limit_exceeded");
    vi.unstubAllEnvs();
  });
});

import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  getSource,
  insertSource,
  listSources,
  requeueSource,
} from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import {
  knowledgeChunks,
  knowledgeSourceVersions,
} from "@/lib/server/db/schema";
import { eq } from "drizzle-orm";
import { seedUser } from "./helpers";

let blob: ReturnType<typeof memoryBlobStore>;
beforeEach(() => {
  blob = memoryBlobStore();
  setBlobStoreForTests(blob);
  process.env.EMBEDDING_MODEL = "none";
});

async function setup(
  file: string,
  kind: "text" | "markdown" | "pdf",
  bytes?: Uint8Array,
) {
  const db = await getDb();
  const ownerId = await seedUser();
  const persona = await createPersona(db, ownerId, { name: "Keeper" });
  const path = `knowledge/${ownerId}/${persona.id}/${crypto.randomUUID()}-${file}`;
  await blob.put(
    path,
    bytes ?? (await readFile(`tests/fixtures/${file}`)),
    "text/plain",
  );
  const source = await insertSource(db, ownerId, {
    personaId: persona.id,
    kind,
    title: file,
    blobPath: path,
  });
  const msg = {
    v: 1 as const,
    ownerId,
    personaId: persona.id,
    sourceId: source.id,
    sourceVersion: 1,
    reason: "upload" as const,
  };
  return { db, ownerId, persona, source, msg };
}

describe("ingestion", () => {
  it("ingests a text file, writes a snapshot and is idempotent on redelivery", async () => {
    const { db, ownerId, source, msg } = await setup("lighthouse.txt", "text");
    expect(await ingestSource(db, msg)).toBe("ready");
    const first = await db
      .select()
      .from(knowledgeChunks)
      .where(eq(knowledgeChunks.sourceId, source.id));
    expect(first.length).toBeGreaterThan(0);
    expect(first.some((c) => c.text.includes("relit in 1923"))).toBe(true);
    // Redelivery of the same message: same chunk count, one version row.
    expect(await ingestSource(db, msg)).toBe("ready");
    const second = await db
      .select()
      .from(knowledgeChunks)
      .where(eq(knowledgeChunks.sourceId, source.id));
    expect(second).toHaveLength(first.length);
    const versions = await db
      .select()
      .from(knowledgeSourceVersions)
      .where(eq(knowledgeSourceVersions.sourceId, source.id));
    expect(versions).toHaveLength(1);
    const snap = await blob.get(versions[0].snapshotBlobPath);
    expect(new TextDecoder().decode(snap!.bytes)).toContain("relit in 1923");
    const row = await getSource(db, ownerId, source.id);
    expect(row).toMatchObject({ status: "ready", passageCount: first.length });
  });

  it("drops stale messages after a version bump", async () => {
    const { db, ownerId, source, msg } = await setup("orchard.md", "markdown");
    await requeueSource(db, ownerId, source.id);
    expect(await ingestSource(db, msg)).toBe("stale");
    expect(await ingestSource(db, { ...msg, sourceVersion: 2 })).toBe("ready");
    const chunks = await db
      .select()
      .from(knowledgeChunks)
      .where(eq(knowledgeChunks.sourceId, source.id));
    expect(chunks.every((c) => c.sourceVersion === 2)).toBe(true);
    expect(chunks.some((c) => c.location.startsWith("§"))).toBe(true);
  });

  it("marks a failed parse as failed with a reason", async () => {
    const { db, ownerId, source, msg } = await setup(
      "broken.pdf",
      "pdf",
      new TextEncoder().encode("not a pdf"),
    );
    expect(await ingestSource(db, msg)).toBe("failed");
    const row = await getSource(db, ownerId, source.id);
    expect(row?.status).toBe("failed");
    expect(row?.error).toMatch(/PDF/);
  });

  it("parses the PDF fixture with page locations", async () => {
    const { db, source, msg } = await setup("small.pdf", "pdf");
    expect(await ingestSource(db, msg)).toBe("ready");
    const chunks = await db
      .select()
      .from(knowledgeChunks)
      .where(eq(knowledgeChunks.sourceId, source.id));
    expect(chunks[0].location).toMatch(/^p\. \d+$/);
  });

  it("never lists another owner's sources", async () => {
    const { db, persona } = await setup("lighthouse.txt", "text");
    const stranger = await seedUser("Stranger");
    expect(await listSources(db, stranger, persona.id)).toEqual([]);
  });
});

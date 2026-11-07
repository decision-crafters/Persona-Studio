import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("@/lib/server/require-owner", () => ({
  ownerOr401: async (request: Request) => {
    const ownerId = request.headers.get("x-test-owner");
    return ownerId
      ? { ownerId, name: "Owner", email: "owner@example.test" }
      : Response.json({ error: { code: "unauthorized" } }, { status: 401 });
  },
}));

import { POST } from "@/app/api/knowledge/upload/route";
import { getDb } from "@/lib/server/db/client";
import { knowledgeChunks } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import { getSource, insertSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import {
  addUrlSource,
  registerUploadedSource,
} from "@/lib/server/knowledge-service";
import { seedUser } from "./helpers";

/**
 * 009 T025 / threat-model U1–U3 (FR-020): uploads need an allowed extension and type,
 * their content must match the type before anything is indexed, the size is capped,
 * and a persona has a source limit. Refusals use the contract's codes and messages.
 */
process.env.EMBEDDING_MODEL = "none";

describe("upload limits (U1–U3)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  const blob = memoryBlobStore();

  beforeAll(async () => {
    setBlobStoreForTests(blob);
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
  });
  afterEach(() => vi.unstubAllEnvs());

  function upload(name: string, type: string, bytes: Uint8Array | string) {
    const form = new FormData();
    form.set("personaId", personaId);
    form.set("file", new File([bytes], name, { type }));
    return POST(
      new Request("http://test/api/knowledge/upload", {
        method: "POST",
        headers: { "x-test-owner": ownerId },
        body: form,
      }),
    );
  }

  async function errorOf(res: Response) {
    return ((await res.json()) as { error: { code: string; message: string } })
      .error;
  }

  it("refuses a disallowed extension even with an allowed type (415)", async () => {
    const res = await upload("tool.exe", "application/pdf", "%PDF-1.4");
    expect(res.status).toBe(415);
    expect(await errorOf(res)).toEqual({
      code: "unsupported_type",
      message: "Only PDF, plain text and Markdown files can be added.",
    });
  });

  it("refuses an allowed extension with a disallowed type (415)", async () => {
    const res = await upload("page.pdf", "text/html", "<html></html>");
    expect(res.status).toBe(415);
  });

  it("accepts an allowed extension with an unknown type, leaving the content check to ingestion", async () => {
    const res = await upload("notes.md", "", "# Notes\n\nHello.");
    expect(res.status).toBe(200);
  });

  it("refuses a file over the size limit (413)", async () => {
    vi.stubEnv("KNOWLEDGE_MAX_FILE_MB", "1");
    const res = await upload(
      "big.txt",
      "text/plain",
      new Uint8Array(1024 * 1024 + 1).fill(97),
    );
    expect(res.status).toBe(413);
    expect((await errorOf(res)).message).toBe("This file is larger than 1 MB.");
  });

  async function ingestFile(
    title: string,
    kind: "pdf" | "text" | "markdown",
    bytes: Uint8Array | string,
  ) {
    const blobPath = `knowledge/${ownerId}/${personaId}/${randomUUID()}-${title}`;
    await blob.put(
      blobPath,
      typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes,
      "application/octet-stream",
    );
    const source = await insertSource(db, ownerId, {
      personaId,
      kind,
      title,
      blobPath,
    });
    await ingestSource(db, {
      v: 1,
      ownerId,
      personaId,
      sourceId: source.id,
      sourceVersion: 1,
      reason: "upload",
    });
    const row = await getSource(db, ownerId, source.id);
    const chunks = await db
      .select()
      .from(knowledgeChunks)
      .where(eq(knowledgeChunks.sourceId, source.id));
    return { row: row!, chunks };
  }

  it("marks a 'PDF' that isn't a PDF as failed and indexes nothing", async () => {
    const { row, chunks } = await ingestFile("fake.pdf", "pdf", "hello there");
    expect(row.status).toBe("failed");
    expect(row.error).toBe("This file doesn't look like a PDF.");
    expect(chunks).toHaveLength(0);
  });

  it("marks text with NUL bytes or invalid UTF-8 as failed and indexes nothing", async () => {
    const nul = await ingestFile("bin.txt", "text", "abc\u0000def");
    expect(nul.row.status).toBe("failed");
    expect(nul.row.error).toBe("This file isn't plain text.");
    expect(nul.chunks).toHaveLength(0);
    const bad = await ingestFile(
      "bad.md",
      "markdown",
      new Uint8Array([0x23, 0x20, 0xff, 0xfe, 0x41]),
    );
    expect(bad.row.status).toBe("failed");
    expect(bad.chunks).toHaveLength(0);
  });

  it("still ingests valid text", async () => {
    const ok = await ingestFile(
      "ok.txt",
      "text",
      "The lamp was relit in 1923.",
    );
    expect(ok.row.status).toBe("ready");
    expect(ok.chunks.length).toBeGreaterThan(0);
  });

  it("refuses a stored file that is larger than the limit, whatever was declared", async () => {
    vi.stubEnv("KNOWLEDGE_MAX_FILE_MB", "1");
    const { row, chunks } = await ingestFile(
      "huge.txt",
      "text",
      new Uint8Array(1024 * 1024 + 10).fill(97),
    );
    expect(row.status).toBe("failed");
    expect(row.error).toBe("This file is larger than 1 MB.");
    expect(chunks).toHaveLength(0);
  });

  it("refuses a new source once the persona has the maximum (409 / limit_exceeded)", async () => {
    const otherOwner = await seedUser();
    const p = await createPersona(db, otherOwner, { name: "Bo" });
    vi.stubEnv("KNOWLEDGE_MAX_SOURCES_PER_PERSONA", "1");
    await insertSource(db, otherOwner, {
      personaId: p.id,
      kind: "text",
      title: "one.txt",
      blobPath: `knowledge/${otherOwner}/${p.id}/${randomUUID()}-one.txt`,
    });
    const url = await addUrlSource(db, otherOwner, {
      personaId: p.id,
      url: "https://example.com/two",
    });
    expect(url.ok).toBe(false);
    expect(!url.ok && url.error).toMatchObject({
      code: "limit_exceeded",
      message: "This persona already has 1 sources. Remove one to add another.",
    });
    const reg = await registerUploadedSource(db, otherOwner, {
      personaId: p.id,
      blobPathname: `knowledge/${otherOwner}/${p.id}/${randomUUID()}-two.txt`,
      title: "two.txt",
      contentType: "text/plain",
      size: 10,
    });
    expect(!reg.ok && reg.error.code).toBe("limit_exceeded");
    // The upload route refuses before storing anything.
    const form = new FormData();
    form.set("personaId", p.id);
    form.set("file", new File(["x"], "three.txt", { type: "text/plain" }));
    const res = await POST(
      new Request("http://test/api/knowledge/upload", {
        method: "POST",
        headers: { "x-test-owner": otherOwner },
        body: form,
      }),
    );
    expect(res.status).toBe(409);
  });
});

import { beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import {
  createOwnerMarkdown,
  getArtifactDetail,
} from "@/lib/server/artifacts/service";
import { createPersona } from "@/lib/server/repos/personas";
import { insertSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import { seedUser } from "./helpers";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

vi.mock("@/lib/server/require-owner", () => ({
  ownerOr401: async (request: Request) => {
    const ownerId = request.headers.get("x-test-owner");
    return ownerId
      ? { ownerId, name: "Owner", email: "owner@example.test" }
      : Response.json({ error: { code: "unauthorized" } }, { status: 401 });
  },
}));

import { GET } from "@/app/api/artifacts/[artifactId]/versions/[version]/download/route";

process.env.EMBEDDING_MODEL = "none";

/** 011 T034: download gating and attachment headers (AR6, AR8). */
describe("artifact download", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let otherId: string;
  let artifactId: string;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser();
    otherId = await seedUser("Other");
    const personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
    const blobPath = `knowledge/${ownerId}/${personaId}/${randomUUID()}-lighthouse.txt`;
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
      personaId,
      kind: "text",
      title: "Lighthouse log",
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
    const note = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Cited download",
      content: "The lamp was relit.",
      sourceId: source.id,
    });
    if (!note.ok) throw new Error("setup failed");
    artifactId = note.data.artifactId;
  });

  function get(owner: string | null, query = "") {
    return GET(
      new Request(
        `http://test/api/artifacts/${artifactId}/versions/1/download${query}`,
        { headers: owner ? { "x-test-owner": owner } : {} },
      ),
      { params: Promise.resolve({ artifactId, version: "1" }) },
    );
  }

  it("refuses a caller without a session and hides another owner", async () => {
    expect((await get(null)).status).toBe(401);
    expect((await get(otherId)).status).toBe(404);
  });

  it("downloads Markdown with attachment headers and optional sources", async () => {
    const plain = await get(ownerId);
    const plainBody = await plain.text();
    expect(plain.status).toBe(200);
    expect(plain.headers.get("content-disposition")).toContain("attachment");
    expect(plain.headers.get("content-disposition")).toContain("note.md");
    expect(plain.headers.get("x-content-type-options")).toBe("nosniff");
    expect(plain.headers.get("cache-control")).toBe("private, no-store");
    expect(plainBody).toContain("The lamp was relit.");
    expect(plainBody).not.toContain("## Sources");

    const withSources = await get(ownerId, "?includeSources=1");
    const body = await withSources.text();
    expect(body).toContain("The lamp was relit.");
    expect(body).toContain("## Sources");
    expect(body).toContain("Lighthouse log");
    const detail = await getArtifactDetail(db, ownerId, { artifactId });
    expect(detail.ok && detail.data.textContent).not.toContain("## Sources");
  });
});

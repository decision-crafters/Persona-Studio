import { beforeAll, describe, expect, it, vi } from "vitest";
import { requeueSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import { removeSource } from "@/lib/server/knowledge-service";
import { GET } from "@/app/api/knowledge/sources/[sourceId]/versions/[version]/snapshot/route";
import { seedCitedConversation, seedUser } from "./helpers";

// Hoisted above the imports. The session check is covered in auth-owner.test.ts;
// here the owner comes from a header.
vi.mock("@/lib/server/require-owner", () => ({
  ownerOr401: async (request: Request) => {
    const ownerId = request.headers.get("x-test-owner");
    return ownerId
      ? { ownerId, name: "Owner", email: "owner@example.test" }
      : Response.json({ error: { code: "unauthorized" } }, { status: 401 });
  },
}));

function getSnapshot(
  ownerId: string | null,
  sourceId: string,
  version: number,
) {
  const headers = new Headers();
  if (ownerId) headers.set("x-test-owner", ownerId);
  return GET(
    new Request(
      `http://test/api/knowledge/sources/${sourceId}/versions/${version}/snapshot`,
      { headers },
    ),
    { params: Promise.resolve({ sourceId, version: String(version) }) },
  );
}

/** T119: the cited version's snapshot outlives replacement and removal (FR-011, FR-014). */
describe("GET /api/knowledge/sources/:id/versions/:v/snapshot", () => {
  let ctx: Awaited<ReturnType<typeof seedCitedConversation>>;
  beforeAll(async () => {
    ctx = await seedCitedConversation();
  });

  it("returns the captured text of the cited version", async () => {
    const res = await getSnapshot(ctx.ownerId, ctx.sourceId, 1);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(decodeURIComponent(res.headers.get("X-Source-Title")!)).toBe(
      "Lighthouse log",
    );
    const text = await res.text();
    expect(text).toContain(ctx.citation.passage.slice(0, 40));
  });

  it("still returns version 1 after the source is replaced", async () => {
    const path = `knowledge/${ctx.ownerId}/${ctx.personaId}/replaced.txt`;
    await ctx.blob.put(path, "A completely different log.", "text/plain");
    await requeueSource(ctx.db, ctx.ownerId, ctx.sourceId, { blobPath: path });
    await ingestSource(ctx.db, {
      v: 1,
      ownerId: ctx.ownerId,
      personaId: ctx.personaId,
      sourceId: ctx.sourceId,
      sourceVersion: 2,
      reason: "replace",
    });

    const v1 = await getSnapshot(ctx.ownerId, ctx.sourceId, 1);
    expect(await v1.text()).toContain("1923");
    const v2 = await getSnapshot(ctx.ownerId, ctx.sourceId, 2);
    expect(await v2.text()).toContain("A completely different log.");
  });

  it("still returns version 1 after the source is removed", async () => {
    await removeSource(ctx.db, ctx.ownerId, ctx.sourceId);
    const res = await getSnapshot(ctx.ownerId, ctx.sourceId, 1);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("1923");
  });

  it("404s for another owner, an unknown version or a bad version", async () => {
    const stranger = await seedUser("Stranger");
    expect((await getSnapshot(stranger, ctx.sourceId, 1)).status).toBe(404);
    expect((await getSnapshot(ctx.ownerId, ctx.sourceId, 99)).status).toBe(404);
    expect((await getSnapshot(ctx.ownerId, ctx.sourceId, 0)).status).toBe(404);
  });

  it("401s without a session", async () => {
    expect((await getSnapshot(null, ctx.sourceId, 1)).status).toBe(401);
  });
});

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { researchRuns, toolSources, tools } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import { createResearchRun, setRunStatus } from "@/lib/server/repos/research";
import { claimPage, claimSearch } from "@/lib/server/runs/budget";
import { seedUser } from "./helpers";

/**
 * 007 T010 (research R6, FR-009, SC-004): budget claims are conditional updates. A claim at
 * the limit returns `{ ok: false, limitReached: true }` and marks the run; a claim on a run
 * that isn't running never succeeds. (Tested on PGlite, since the claim is SQL.)
 */
describe("research budget claims", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let toolId: string;

  const runWith = async (maxSearches: number, maxPages: number) => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "What is the tide?",
      searchToolId: toolId,
      searchGrant: "auto",
      maxSearches,
      maxPages,
    });
    await setRunStatus(db, ownerId, runId, ["queued"], "running");
    return runId;
  };

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser("Research Budget");
    personaId = (await createPersona(db, ownerId, { name: "Tide" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Search",
        url: "https://mcp.example/mcp",
      })
      .returning();
    toolId = (
      await db
        .insert(tools)
        .values({
          id: randomUUID(),
          ownerId,
          toolSourceId: source.id,
          name: "web_search",
          kind: "read",
          permission: "auto",
        })
        .returning()
    )[0].id;
  });

  it("claims up to the limit, then refuses and marks the run", async () => {
    const runId = await runWith(2, 1);
    expect(await claimSearch(db, ownerId, runId)).toEqual({
      ok: true,
      used: 1,
    });
    expect(await claimSearch(db, ownerId, runId)).toEqual({
      ok: true,
      used: 2,
    });
    expect(await claimSearch(db, ownerId, runId)).toEqual({
      ok: false,
      limitReached: true,
    });
    expect(await claimPage(db, ownerId, runId)).toEqual({ ok: true, used: 1 });
    expect(await claimPage(db, ownerId, runId)).toEqual({
      ok: false,
      limitReached: true,
    });
    const [r] = await db
      .select()
      .from(researchRuns)
      .where(eq(researchRuns.runId, runId));
    expect(r).toMatchObject({
      searchesUsed: 2,
      pagesUsed: 1,
      limitReached: true,
    });
  });

  it("concurrent claims never pass the limit", async () => {
    const runId = await runWith(3, 1);
    const results = await Promise.all(
      Array.from({ length: 8 }, () => claimSearch(db, ownerId, runId)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
  });

  it("a run that isn't running never gets a claim", async () => {
    const runId = await runWith(5, 5);
    expect(await setRunStatus(db, ownerId, runId, ["running"], "stopped")).toBe(
      true,
    );
    expect(await claimSearch(db, ownerId, runId)).toEqual({ ok: false });
    expect(await claimPage(db, ownerId, runId)).toEqual({ ok: false });
    // Terminal states never change again.
    expect(
      await setRunStatus(db, ownerId, runId, ["stopped"] as never, "running"),
    ).toBe(false);
  });
});

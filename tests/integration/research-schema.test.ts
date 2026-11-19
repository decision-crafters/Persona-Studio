import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  personas,
  researchNotes,
  researchPages,
  researchRuns,
  researchSteps,
  runs,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  insertResearchPage,
  upsertResearchStep,
} from "@/lib/server/repos/research";
import { seedUser } from "./helpers";

/**
 * 007 T008 (data-model.md): the research tables' CHECKs, uniques and cascades. `runs` is
 * the generic run table (003 adds kinds); the research-only columns live on research_runs.
 */
type Db = Awaited<ReturnType<typeof getDb>>;

async function seedSearchTool(db: Db, ownerId: string, personaId: string) {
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
  const [tool] = await db
    .insert(tools)
    .values({
      id: randomUUID(),
      ownerId,
      toolSourceId: source.id,
      name: "web_search",
      kind: "read",
      permission: "auto",
    })
    .returning();
  return { sourceId: source.id, toolId: tool.id };
}

describe("research schema", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  let toolId: string;
  let sourceId: string;

  const newRun = (over: Record<string, unknown> = {}) =>
    createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp relit?",
      searchToolId: toolId,
      searchGrant: "auto",
      ...over,
    });

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser("Research Schema");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    ({ toolId, sourceId } = await seedSearchTool(db, ownerId, personaId));
  });

  it("creates a run with its research row and default budgets", async () => {
    const { runId } = await newRun();
    const [run] = await db.select().from(runs).where(eq(runs.id, runId));
    expect(run).toMatchObject({ kind: "research", status: "queued" });
    const [r] = await db
      .select()
      .from(researchRuns)
      .where(eq(researchRuns.runId, runId));
    expect(r).toMatchObject({
      maxSearches: 5,
      maxPages: 10,
      searchesUsed: 0,
      pagesUsed: 0,
      limitReached: false,
    });
  });

  it("enforces budget bounds and used ≤ max", async () => {
    for (const over of [
      { maxSearches: 0 },
      { maxSearches: 21 },
      { maxPages: 0 },
      { maxPages: 41 },
    ])
      await expect(newRun(over)).rejects.toThrow();
    const { runId } = await newRun({ maxSearches: 1 });
    await expect(
      db.execute(
        sql`update research_runs set searches_used = 2 where run_id = ${runId}`,
      ),
    ).rejects.toThrow();
  });

  it("requires granted_at for a run grant", async () => {
    await expect(newRun({ searchGrant: "run_grant" })).rejects.toThrow();
    const ok = await newRun({
      searchGrant: "run_grant",
      grantedAt: new Date(),
    });
    expect(ok.runId).toBeTruthy();
  });

  it("bounds the question (3–500) and the scope note (≤ 1,000)", async () => {
    await expect(newRun({ question: "ab" })).rejects.toThrow();
    await expect(newRun({ question: "x".repeat(501) })).rejects.toThrow();
    await expect(newRun({ scopeNote: "x".repeat(1001) })).rejects.toThrow();
  });

  it("keeps pages unique per (run, url) and steps unique per (run, seq)", async () => {
    const { runId } = await newRun();
    const a = await insertResearchPage(db, ownerId, {
      runId,
      url: "https://example.org/a",
      title: "A",
      snapshotBlobPath: "research/x.txt",
      snapshotBytes: 10,
    });
    const b = await insertResearchPage(db, ownerId, {
      runId,
      url: "https://example.org/a",
      title: "A again",
      snapshotBlobPath: "research/y.txt",
      snapshotBytes: 10,
    });
    expect(b.id).toBe(a.id);
    expect(b.created).toBe(false);
    const s1 = await upsertResearchStep(db, ownerId, {
      id: `${runId}:plan`,
      runId,
      kind: "search",
      detail: { query: "lamp", resultCount: 3 },
    });
    const s1again = await upsertResearchStep(db, ownerId, {
      id: `${runId}:plan`,
      runId,
      kind: "search",
      detail: { query: "lamp", resultCount: 3 },
    });
    const s2 = await upsertResearchStep(db, ownerId, {
      id: `${runId}:read1`,
      runId,
      kind: "read",
      detail: { url: "https://example.org/a", pageId: a.id },
    });
    expect(s1again.seq).toBe(s1.seq);
    expect(s2.seq).toBe(s1.seq + 1);
    await expect(
      db.execute(
        sql`update research_steps set seq = ${s1.seq} where id = ${s2.id}`,
      ),
    ).rejects.toThrow();
  });

  it("bounds a note's quote (≤ 1,200) and note (≤ 500)", async () => {
    const { runId } = await newRun();
    const page = await insertResearchPage(db, ownerId, {
      runId,
      url: "https://example.org/n",
      title: "N",
      snapshotBlobPath: "research/n.txt",
      snapshotBytes: 10,
    });
    const base = {
      ownerId,
      runId,
      pageId: page.id,
      quoteOffset: 0,
    };
    await expect(
      db
        .insert(researchNotes)
        .values({ ...base, id: randomUUID(), quote: "x".repeat(1201) }),
    ).rejects.toThrow();
    await expect(
      db.insert(researchNotes).values({
        ...base,
        id: randomUUID(),
        quote: "ok",
        note: "x".repeat(501),
      }),
    ).rejects.toThrow();
  });

  it("removing the search tool keeps past runs (search tool set to null)", async () => {
    const { runId } = await newRun();
    await db.delete(toolSources).where(eq(toolSources.id, sourceId));
    const [r] = await db
      .select()
      .from(researchRuns)
      .where(eq(researchRuns.runId, runId));
    expect(r.searchToolId).toBeNull();
    ({ toolId, sourceId } = await seedSearchTool(db, ownerId, personaId));
  });

  it("deleting a persona cascades through runs to every research table", async () => {
    const { runId } = await newRun();
    await insertResearchPage(db, ownerId, {
      runId,
      url: "https://example.org/c",
      title: "C",
      snapshotBlobPath: "research/c.txt",
      snapshotBytes: 10,
    });
    await db.delete(personas).where(eq(personas.id, personaId));
    for (const [table, col] of [
      [runs, runs.id],
      [researchRuns, researchRuns.runId],
      [researchPages, researchPages.runId],
      [researchSteps, researchSteps.runId],
    ] as const)
      expect(await db.select().from(table).where(eq(col, runId))).toHaveLength(
        0,
      );
  });

  it("a research run needs a persona; other kinds may not (003 rooms)", async () => {
    await expect(
      db.insert(runs).values({
        id: randomUUID(),
        ownerId,
        kind: "research",
        status: "queued",
      }),
    ).rejects.toThrow();
  });
});

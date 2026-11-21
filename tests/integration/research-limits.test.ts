import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { researchRuns, toolSources, tools } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  getResearchBrief,
  listResearchSteps,
} from "@/lib/server/repos/research";
import {
  beginRun,
  composeBrief,
  readPageStep,
  runState,
  searchStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import { getResearchRunView } from "@/lib/server/runs/research/view";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T050 (US4-1, FR-009, SC-004): at a limit the run records exactly one "limit" step,
 * marks itself, makes no further search or page call, and its brief is incomplete and
 * says the limit was reached.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

describe("research limits", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  let personaId: string;
  let toolId: string;

  const newRun = async (limits: {
    maxSearches?: number;
    maxPages?: number;
  }) => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: toolId,
      searchGrant: "auto",
      ...limits,
    });
    await beginRun(runId);
    return runId;
  };
  const searchCalls = () =>
    fake.calls.filter((c) => c.name === "web_search").length;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Limits");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    fake = await startFakeMcpServer({
      research: {
        results: [
          { url: `${FIXTURE_ORIGIN}/lamp-history`, title: "Lamp", snippet: "" },
        ],
      },
    });
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Fake search",
        url: fake.url,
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
          annotations: { readOnlyHint: true },
        })
        .returning()
    )[0].id;
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    await fake.close();
  });

  it("at the search limit: one limit step, the run marked, no further search call", async () => {
    const runId = await newRun({ maxSearches: 1 });
    expect(await searchStep(runId, "s1", { query: "lamp" })).toHaveProperty(
      "results",
    );
    const before = searchCalls();
    for (const id of ["s2", "s3", "s4"])
      expect(await searchStep(runId, id, { query: "lamp" })).toEqual({
        limitReached: true,
      });
    expect(searchCalls()).toBe(before);
    const steps = await listResearchSteps(db, ownerId, runId);
    expect(steps.filter((s) => s.kind === "limit")).toHaveLength(1);
    expect(steps.map((s) => s.kind)).toEqual(["search", "limit"]);
    const [row] = await db
      .select()
      .from(researchRuns)
      .where(eq(researchRuns.runId, runId));
    expect(row).toMatchObject({ searchesUsed: 1, limitReached: true });
    expect(await runState(runId)).toMatchObject({ limitReached: true });
  });

  it("at the page limit: one limit step, and no further page is read", async () => {
    const runId = await newRun({ maxPages: 1 });
    const first = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    expect(first).toHaveProperty("pageId");
    for (const id of ["r2", "r3"])
      expect(
        await readPageStep(runId, id, { url: `${FIXTURE_ORIGIN}/keeper-log` }),
      ).toEqual({ limitReached: true });
    const steps = await listResearchSteps(db, ownerId, runId);
    expect(steps.map((s) => s.kind)).toEqual(["read", "limit"]);
  });

  it("the brief is incomplete, and the run page says the limit was reached", async () => {
    const runId = await newRun({ maxSearches: 1 });
    await searchStep(runId, "s1", { query: "lamp" });
    await searchStep(runId, "s2", { query: "lamp" });
    const page = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    if (!("pageId" in page)) throw new Error("no page");
    await takeNoteStep(runId, "n1", {
      pageId: page.pageId,
      quote: "relit on 3 March 1898 by keeper Ada Moss",
    });
    const state = await runState(runId);
    await composeBrief(runId, {
      incomplete: state.stopped || state.limitReached,
    });
    expect(await getResearchBrief(db, ownerId, runId)).toMatchObject({
      incomplete: true,
    });
    const view = (await getResearchRunView(db, ownerId, runId))!;
    expect(view.brief?.incompleteReason).toBe(
      "This brief is incomplete: the run reached its search limit before it finished.",
    );
    expect(view.steps.map((s) => s.kind)).toContain("limit");
  });
});

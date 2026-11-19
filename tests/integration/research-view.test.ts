import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { toolSources, tools } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import { createResearchRun } from "@/lib/server/repos/research";
import { startResearchRun } from "@/lib/server/runs/engine";
import {
  beginRun,
  composeBrief,
  finishRun,
  readPageStep,
  searchStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { getResearchRunView } from "@/lib/server/runs/research/view";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T035 (FR-003, FR-012): the run page's read model (steps, limits, the brief and its
 * citations), owner-scoped; and the start rules: one active run per persona, and a
 * research_run rate limit.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

describe("research run view and start rules", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let toolId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const noStart = async () => ({ runId: `wrun-${randomUUID()}` });

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research View");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    fake = await startFakeMcpServer({
      research: {
        results: [
          {
            url: `${FIXTURE_ORIGIN}/lamp-history`,
            title: "Lamp history",
            snippet: "",
          },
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
        })
        .returning()
    )[0].id;
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    await fake.close();
  });

  it("shows a finished run's steps, limits, brief and citations", async () => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: toolId,
      searchGrant: "auto",
    });
    await beginRun(runId);
    await searchStep(runId, "s1", { query: "lamp" });
    const page = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    if (!("pageId" in page)) throw new Error("no page");
    await takeNoteStep(runId, "n1", {
      pageId: page.pageId,
      quote: "relit on 3 March 1898 by keeper Ada Moss",
    });
    await composeBrief(runId, { incomplete: false });
    await finishRun(runId, "complete");

    const v = await getResearchRunView(db, ownerId, runId);
    expect(v).toMatchObject({
      id: runId,
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      status: "complete",
      searchTool: {
        toolName: "web_search",
        sourceName: "Fake search",
        grant: "auto",
      },
      limits: {
        maxSearches: 5,
        maxPages: 10,
        searchesUsed: 1,
        pagesUsed: 1,
        limitReached: false,
      },
    });
    expect(v!.steps.map((s) => s.kind)).toEqual(["search", "read", "note"]);
    expect(v!.steps[0]).toMatchObject({
      kind: "search",
      query: "lamp",
      resultCount: 1,
    });
    expect(v!.steps[1]).toMatchObject({
      kind: "read",
      title: "Cape Wren lamp history",
    });
    expect(v!.steps[2]).toMatchObject({
      kind: "note",
      quote: "relit on 3 March 1898 by keeper Ada Moss",
    });
    expect(v!.brief).toMatchObject({ grounded: true, incomplete: false });
    expect(v!.brief!.citations[0]).toMatchObject({
      n: "1",
      url: `${FIXTURE_ORIGIN}/lamp-history`,
      passage: "relit on 3 March 1898 by keeper Ada Moss",
    });
    // No engine ids or secrets in the view.
    expect(JSON.stringify(v)).not.toContain("workflowRunId");
  });

  it("another owner sees nothing", async () => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "Anything at all?",
      searchToolId: toolId,
      searchGrant: "auto",
    });
    expect(
      await getResearchRunView(db, await seedUser("View Intruder"), runId),
    ).toBeNull();
  });

  it("refuses a second run while the persona has one running", async () => {
    const other = (await createPersona(db, ownerId, { name: "Busy" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId: other,
        name: "S",
        url: fake.url,
      })
      .returning();
    const tid = (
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
    const input = {
      personaId: other,
      question: "First question?",
      searchToolId: tid,
    };
    const first = await startResearchRun(db, ownerId, input, {
      start: noStart,
    });
    expect(first.ok).toBe(true);
    const second = await startResearchRun(db, ownerId, input, {
      start: noStart,
    });
    expect(
      !second.ok && (second.error.issues as { reason?: string }).reason,
    ).toBe("run_active");
  });

  it("applies the research_run rate limit", async () => {
    const owner2 = await seedUser("Research Rate");
    const p2 = (await createPersona(db, owner2, { name: "Rate" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId: owner2,
        personaId: p2,
        name: "S",
        url: fake.url,
      })
      .returning();
    const tid = (
      await db
        .insert(tools)
        .values({
          id: randomUUID(),
          ownerId: owner2,
          toolSourceId: source.id,
          name: "web_search",
          kind: "read",
          permission: "auto",
        })
        .returning()
    )[0].id;
    process.env.RATE_LIMIT_RESEARCH_RUNS_PER_HOUR = "0";
    try {
      const r = await startResearchRun(
        db,
        owner2,
        { personaId: p2, question: "Rate limited?", searchToolId: tid },
        { start: noStart },
      );
      expect(!r.ok && r.error.code).toBe("rate_limited");
    } finally {
      delete process.env.RATE_LIMIT_RESEARCH_RUNS_PER_HOUR;
    }
  });
});

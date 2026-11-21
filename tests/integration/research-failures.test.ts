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
  getResearchRun,
  listResearchSteps,
} from "@/lib/server/repos/research";
import {
  SEARCH_RETRY_AFTER_MS,
  SearchRetryLater,
  beginRun,
  readPageStep,
  searchStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T051 (US4-2, research R10): how a search failure is handled. A rate limit retries
 * later; a refused key, a payment demand, or an outage on the last attempt fails the run,
 * naming the tool and its source, and keeps the findings. A retried try gives its search
 * back, so the run is charged once per search made.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

const FIRST = { attempt: 1, maxAttempts: 4 };
const LAST = { attempt: 4, maxAttempts: 4 };

describe("research search failures", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  const servers: { close: () => Promise<void> }[] = [];

  /** A running run whose search tool is on a fake server answering `status`. */
  const runOn = async (opts: Parameters<typeof startFakeMcpServer>[0]) => {
    const fake = await startFakeMcpServer(opts);
    servers.push(fake);
    const personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Flaky search",
        url: fake.url,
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
        annotations: { readOnlyHint: true },
      })
      .returning();
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: tool.id,
      searchGrant: "auto",
    });
    await beginRun(runId);
    return { runId, toolId: tool.id, fake };
  };
  const used = async (runId: string) =>
    (
      await db
        .select({ n: researchRuns.searchesUsed })
        .from(researchRuns)
        .where(eq(researchRuns.runId, runId))
    )[0].n;
  const status = async (runId: string) =>
    (await getResearchRun(db, ownerId, runId))!.run;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Failures");
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    for (const s of servers) await s.close();
  });

  it("a 429 retries after 30 s and gives the search back", async () => {
    const { runId } = await runOn({
      research: { results: [] },
      callHttpStatus: 429,
    });
    const e = await searchStep(runId, "s1", { query: "lamp" }, FIRST).catch(
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(SearchRetryLater);
    expect((e as SearchRetryLater).retryAfterMs).toBe(SEARCH_RETRY_AFTER_MS);
    expect(SEARCH_RETRY_AFTER_MS).toBe(30_000);
    expect(await used(runId)).toBe(0);
    expect((await status(runId)).status).toBe("running");
  });

  it("a 429 on the last attempt fails the run, naming the tool and source", async () => {
    const { runId } = await runOn({
      research: { results: [] },
      callHttpStatus: 429,
    });
    const out = await searchStep(runId, "s1", { query: "lamp" }, LAST);
    expect(out).toMatchObject({ failed: expect.any(String) });
    const run = await status(runId);
    expect(run.status).toBe("failed");
    expect(run.error).toBe(
      'The search tool "web_search" (Flaky search) is unavailable: the service answered HTTP 429',
    );
  });

  it.each([401, 402, 403])(
    "an HTTP %i fails the run on the first attempt",
    async (code) => {
      const { runId } = await runOn({
        research: { results: [] },
        callHttpStatus: code,
      });
      const out = await searchStep(runId, "s1", { query: "lamp" }, FIRST);
      expect(out).toMatchObject({ failed: expect.any(String) });
      const run = await status(runId);
      expect(run.status).toBe("failed");
      expect(run.error).toContain(`HTTP ${code}`);
      expect(run.error).toContain("Flaky search");
      expect(await used(runId)).toBe(0);
    },
  );

  it("an outage retries, then fails the run on the last attempt", async () => {
    const { runId } = await runOn({
      research: { results: [] },
      callHttpStatus: 503,
    });
    await expect(
      searchStep(runId, "s1", { query: "lamp" }, FIRST),
    ).rejects.toThrow();
    expect((await status(runId)).status).toBe("running");
    expect(await used(runId)).toBe(0);
    const out = await searchStep(runId, "s1", { query: "lamp" }, LAST);
    expect(out).toMatchObject({ failed: expect.stringContaining("HTTP 503") });
    expect((await status(runId)).status).toBe("failed");
  });

  it("a quota answer inside a normal result (JSON status 429) retries too", async () => {
    const { runId } = await runOn({
      research: {
        results: [],
        searchError: "Too many requests.",
        searchErrorAsJson: true,
        searchErrorStatus: 429,
      },
    });
    await expect(
      searchStep(runId, "s1", { query: "lamp" }, FIRST),
    ).rejects.toBeInstanceOf(SearchRetryLater);
    expect(await used(runId)).toBe(0);
  });

  it("findings so far are kept, with an incomplete brief", async () => {
    const opts: Parameters<typeof startFakeMcpServer>[0] = {
      research: { results: [] },
    };
    const { runId } = await runOn(opts);
    const page = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    if (!("pageId" in page)) throw new Error("no page");
    await takeNoteStep(runId, "n1", {
      pageId: page.pageId,
      quote: "relit on 3 March 1898 by keeper Ada Moss",
    });
    // The service starts refusing the key.
    opts.callHttpStatus = 401;
    const out = await searchStep(runId, "s1", { query: "lamp" }, LAST);
    expect(out).toMatchObject({ failed: expect.any(String) });
    expect((await status(runId)).status).toBe("failed");
    const brief = await getResearchBrief(db, ownerId, runId);
    expect(brief).toMatchObject({ grounded: true, incomplete: true });
    const kinds = (await listResearchSteps(db, ownerId, runId)).map(
      (s) => s.kind,
    );
    expect(kinds).toEqual(["read", "note", "error"]);
  });

  it("a search tool removed mid-run fails the run", async () => {
    const { runId, toolId } = await runOn({ research: { results: [] } });
    await db.delete(tools).where(eq(tools.id, toolId));
    const out = await searchStep(runId, "s1", { query: "lamp" }, FIRST);
    expect(out).toMatchObject({
      failed: expect.stringContaining("was removed"),
    });
    expect((await status(runId)).status).toBe("failed");
  });
});

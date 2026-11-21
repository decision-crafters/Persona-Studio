import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  researchBriefs,
  researchNotes,
  researchPages,
  researchRuns,
  researchSteps,
  runs,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  getResearchRun,
  listResearchSteps,
} from "@/lib/server/repos/research";
import {
  FINDER_TIMEOUT_MS,
  beginRun,
  findSourcesStep,
  pollFinderStep,
} from "@/lib/server/runs/research/steps";
import { listFinderTools, startResearchRun } from "@/lib/server/runs/engine";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T065, T067 (US5, FR-014, research R14): the source finder is called at most once;
 * only the page addresses in its answer are kept (public https only), never its report;
 * an async finder is checked through its status tool and given up after 5 minutes; any
 * failure lets the run go on with search alone.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

const LAMP = `${FIXTURE_ORIGIN}/lamp-history`;
const LOG = `${FIXTURE_ORIGIN}/keeper-log`;

describe("research source finder", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  let personaId: string;
  let otherSourceTool: string;
  const ids: Record<string, string> = {};

  const run = async (finder: string | null, status: string | null = null) => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: ids.web_search,
      searchGrant: "auto",
      finderToolId: finder,
      finderStatusToolId: status,
    });
    await beginRun(runId);
    return runId;
  };
  const callsOf = (name: string) =>
    fake.calls.filter((c) => c.name === name).length;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Finder");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    fake = await startFakeMcpServer({
      research: {
        results: [
          { url: LAMP, title: "Lamp history", snippet: "" },
          { url: LOG, title: "Keeper's log", snippet: "" },
        ],
      },
    });
    const source = async (name: string, url: string) =>
      (
        await db
          .insert(toolSources)
          .values({ id: randomUUID(), ownerId, personaId, name, url })
          .returning()
      )[0].id;
    const research = await source("Fake research", fake.url);
    for (const [name, permission] of [
      ["web_search", "auto"],
      ["deep_research", "auto"],
      ["agent_start", "auto"],
      ["agent_status", "auto"],
      ["missing_research", "auto"],
      ["gated_research", "approval"],
    ] as const)
      ids[name] = (
        await db
          .insert(tools)
          .values({
            id: randomUUID(),
            ownerId,
            toolSourceId: research,
            name,
            kind: "read",
            permission,
            annotations: { readOnlyHint: true },
            fingerprint: `fp-${name}`,
          })
          .returning()
      )[0].id;
    const other = await source("Other service", fake.url);
    otherSourceTool = (
      await db
        .insert(tools)
        .values({
          id: randomUUID(),
          ownerId,
          toolSourceId: other,
          name: "job_status",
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

  it("offers research agents as finders and status checks as status tools", async () => {
    const { finders, statusTools } = await listFinderTools(
      db,
      ownerId,
      personaId,
    );
    expect(finders.map((f) => [f.toolName, f.needsGrant])).toEqual([
      ["agent_start", false],
      ["deep_research", false],
      ["gated_research", true],
      ["missing_research", false],
    ]);
    expect(statusTools.map((t) => t.toolName)).toEqual([
      "agent_status",
      "job_status",
    ]);
  });

  it("keeps only the public https pages the finder suggests, never its report, and calls it once", async () => {
    const runId = await run(ids.deep_research);
    const before = callsOf("deep_research");
    const first = await findSourcesStep(runId);
    // The fake report also names a private address and an http: one; both are dropped.
    expect(first).toEqual({ urls: [LAMP, LOG] });
    expect(callsOf("deep_research") - before).toBe(1);
    expect(fake.calls.at(-1)!.arguments).toEqual({
      query: "When was the lamp at Cape Wren relit?",
    });
    // A replay returns the same pages without calling it again.
    expect(await findSourcesStep(runId)).toEqual(first);
    expect(callsOf("deep_research") - before).toBe(1);
    const steps = await listResearchSteps(db, ownerId, runId);
    expect(steps.map((s) => [s.kind, s.detail])).toEqual([
      ["finder", { toolName: "deep_research", urlCount: 2, urls: [LAMP, LOG] }],
    ]);
    // No report text anywhere in the run's research tables.
    for (const table of [
      researchSteps,
      researchPages,
      researchNotes,
      researchBriefs,
    ]) {
      const rows = await db.select().from(table).where(eq(table.runId, runId));
      expect(JSON.stringify(rows)).not.toContain("Report on");
      expect(JSON.stringify(rows)).not.toContain("10.0.0.5");
      expect(JSON.stringify(rows)).not.toContain("http://example.org");
    }
  });

  it("a finder claimed by an attempt that never finished isn't called again", async () => {
    const runId = await run(ids.deep_research);
    await db
      .update(researchRuns)
      .set({ finderUsed: true })
      .where(eq(researchRuns.runId, runId));
    const before = callsOf("deep_research");
    expect(await findSourcesStep(runId)).toEqual({ urls: [] });
    expect(callsOf("deep_research")).toBe(before);
    const [step] = await listResearchSteps(db, ownerId, runId);
    expect(step.detail).toMatchObject({
      reason: "the source finder didn't answer",
    });
  });

  it("an async finder is checked through its status tool until it finishes", async () => {
    const runId = await run(ids.agent_start, ids.agent_status);
    const started = await findSourcesStep(runId);
    expect(started).toMatchObject({ pending: { jobId: "job-1" } });
    if (!("pending" in started)) return;
    const done = await pollFinderStep(
      runId,
      started.pending.jobId,
      started.pending.startedAt,
    );
    expect(done).toEqual({ urls: [LAMP, LOG] });
    expect(fake.calls.at(-1)).toEqual({
      name: "agent_status",
      arguments: { id: "job-1" },
    });
    const [step] = await listResearchSteps(db, ownerId, runId);
    expect(step.detail).toMatchObject({ toolName: "agent_start", urlCount: 2 });
  });

  it("gives an async finder up after 5 minutes, without calling the status tool", async () => {
    const runId = await run(ids.agent_start, ids.agent_status);
    const started = await findSourcesStep(runId);
    if (!("pending" in started)) throw new Error("not async");
    const before = callsOf("agent_status");
    const out = await pollFinderStep(
      runId,
      started.pending.jobId,
      started.pending.startedAt,
      started.pending.startedAt + FINDER_TIMEOUT_MS,
    );
    expect(out).toEqual({ urls: [] });
    expect(callsOf("agent_status")).toBe(before);
    const [step] = await listResearchSteps(db, ownerId, runId);
    expect(step.detail).toMatchObject({
      reason: "the source finder didn't finish within 5 minutes",
    });
  });

  it("an async finder without a status tool, or a failing finder, leaves search alone", async () => {
    const noStatus = await run(ids.agent_start);
    expect(await findSourcesStep(noStatus)).toEqual({ urls: [] });
    const failing = await run(ids.missing_research);
    expect(await findSourcesStep(failing)).toEqual({ urls: [] });
    const [step] = await listResearchSteps(db, ownerId, failing);
    expect(step.detail).toMatchObject({ reason: "the source finder failed" });
    expect((await getResearchRun(db, ownerId, failing))!.run.status).toBe(
      "running",
    );
  });

  it("a granted finder is called while unchanged, and not after its definition changes (RR7)", async () => {
    const granted = async () => {
      const { runId } = await createResearchRun(db, ownerId, {
        personaId,
        question: "When was the lamp at Cape Wren relit?",
        searchToolId: ids.web_search,
        searchGrant: "auto",
        finderToolId: ids.gated_research,
        finderToolFingerprint: "fp-gated_research",
      });
      await beginRun(runId);
      return runId;
    };
    const before = callsOf("gated_research");
    await findSourcesStep(await granted());
    expect(callsOf("gated_research") - before).toBe(1);
    await db
      .update(tools)
      .set({ fingerprint: "fp-changed" })
      .where(eq(tools.id, ids.gated_research));
    try {
      const runId = await granted();
      expect(await findSourcesStep(runId)).toEqual({ urls: [] });
      expect(callsOf("gated_research") - before).toBe(1);
      const [step] = await listResearchSteps(db, ownerId, runId);
      expect(step.detail).toMatchObject({
        reason: "the source finder is unavailable",
      });
    } finally {
      await db
        .update(tools)
        .set({ fingerprint: "fp-gated_research" })
        .where(eq(tools.id, ids.gated_research));
    }
  });

  it("startResearchRun checks the finder, its status tool and the grant", async () => {
    await db
      .update(runs)
      .set({ status: "complete" })
      .where(eq(runs.personaId, personaId));
    const start = (
      extra: Record<string, unknown>,
      deps: { finderReviewed?: boolean } = {},
    ) =>
      startResearchRun(
        db,
        ownerId,
        {
          personaId,
          question: "When was the lamp at Cape Wren relit?",
          searchToolId: ids.web_search,
          ...extra,
        },
        { ...deps, start: async () => ({ runId: `wrun-${randomUUID()}` }) },
      );
    expect(await start({ finderStatusToolId: ids.agent_status })).toMatchObject(
      { ok: false, error: { code: "invalid_input" } },
    );
    expect(await start({ finderToolId: ids.web_search })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(
      await start({
        finderToolId: ids.agent_start,
        finderStatusToolId: otherSourceTool,
      }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(
      await start(
        { finderToolId: ids.gated_research, finderGrant: true },
        {
          finderReviewed: false,
        },
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "conflict", issues: { reason: "grant_not_reviewed" } },
    });
    expect(await start({ finderToolId: ids.gated_research })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", issues: { reason: "needs_grant" } },
    });
    expect(
      await start(
        { finderToolId: ids.gated_research },
        { finderReviewed: true },
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "invalid_input", issues: { reason: "needs_grant" } },
    });
    const ok = await start(
      { finderToolId: ids.gated_research, finderGrant: true },
      { finderReviewed: true },
    );
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const [row] = await db
      .select({
        finder: researchRuns.finderToolId,
        fp: researchRuns.finderToolFingerprint,
      })
      .from(researchRuns)
      .where(eq(researchRuns.runId, ok.data.runId));
    expect(row).toEqual({
      finder: ids.gated_research,
      fp: "fp-gated_research",
    });
  });
});

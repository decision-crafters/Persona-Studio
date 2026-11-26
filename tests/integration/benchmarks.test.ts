import { randomBytes } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import {
  benchmarkResults,
  benchmarkRuns,
  memoryItems,
  personaSchedules,
  personas,
  roomOutcomes,
  runs,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import { ProviderNotConfiguredError } from "@/lib/server/ai/providers";
import { consumeRateLimit } from "@/lib/server/rate-limit";
import { createPersona } from "@/lib/server/repos/personas";
import {
  deleteBenchmarkRun,
  getBenchmarkComparison,
  getBenchmarkRun,
  listBenchmarkRuns,
  makeDefaultFromBenchmark,
  startBenchmark,
  type BenchmarkDeps,
} from "@/lib/server/benchmarks/service";
import { workspaceSettings } from "@/lib/server/db/schema";
import {
  beginBenchmark,
  finishBenchmark,
  runBenchmarkCheck,
} from "@/lib/server/benchmarks/steps";
import { CHECKS, SUITE_VERSION } from "@/lib/server/benchmarks/checks";
import { seedUser } from "./helpers";

/**
 * 017 T010 (US1; MB1, MB2, MB4; R1, R6): starting a benchmark, its limits and guard, a
 * full run through the steps, the comparison, and that a run changes no owner data.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";

const noEngine: BenchmarkDeps = {
  start: async (runId) => ({ runId: `wrun-${runId}` }),
};

/** Runs a started benchmark to the end the way the workflow does, without the engine. */
async function runAll(runId: string) {
  await beginBenchmark(runId);
  for (const c of CHECKS) await runBenchmarkCheck(runId, c.id);
  await finishBenchmark(runId);
}

describe("model benchmarks (017 US1)", () => {
  let db: Db;
  let ownerId: string;
  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
  });

  it("starts a benchmark run for one model", async () => {
    const r = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [run] = await db.select().from(runs).where(eq(runs.id, r.data.runId));
    expect(run).toMatchObject({
      kind: "benchmark",
      status: "queued",
      ownerId,
      personaId: null,
    });
    const [b] = await db
      .select()
      .from(benchmarkRuns)
      .where(eq(benchmarkRuns.runId, r.data.runId));
    expect(b).toMatchObject({
      modelId: "mock:bench-pass",
      suiteVersion: SUITE_VERSION,
      callsUsed: 0,
    });
  });

  it("refuses a malformed model id or a provider without a key", async () => {
    const bad = await startBenchmark(
      db,
      ownerId,
      { modelId: "no-colon" },
      noEngine,
    );
    expect(!bad.ok && bad.error.code).toBe("invalid_input");
    const long = await startBenchmark(
      db,
      ownerId,
      { modelId: `ollama:${"x".repeat(200)}` },
      noEngine,
    );
    expect(!long.ok && long.error.code).toBe("invalid_input");
    const missing = await startBenchmark(
      db,
      ownerId,
      { modelId: "ollama:some-model" },
      {
        ...noEngine,
        resolveModel: async () => {
          throw new ProviderNotConfiguredError("Add an Ollama Cloud key");
        },
      },
    );
    expect(!missing.ok && missing.error.code).toBe("provider_not_configured");
  });

  it("allows one active run per owner (busy, with the active run's id)", async () => {
    const first = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    const second = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-no-cite" },
      noEngine,
    );
    expect(!second.ok && second.error).toMatchObject({
      code: "conflict",
      issues: { reason: "busy", runId: first.ok ? first.data.runId : "" },
    });
  });

  it("has its own allowance: a 4th start in an hour is refused, chat isn't spent", async () => {
    for (let i = 0; i < 3; i++) {
      const r = await startBenchmark(
        db,
        ownerId,
        { modelId: "mock:bench-pass" },
        noEngine,
      );
      expect(r.ok).toBe(true);
      if (r.ok) await runAll(r.data.runId);
    }
    const fourth = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    expect(!fourth.ok && fourth.error.code).toBe("rate_limited");
    expect(!fourth.ok && fourth.error.message).toMatch(
      /model benchmarks.*Try again in \d+ min/,
    );
    expect((await consumeRateLimit(db, ownerId, "chat_reply")).ok).toBe(true);
  });

  it("refuses on a self-hosted production deployment whose workflow route isn't protected", async () => {
    const r = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      {
        ...noEngine,
        env: { NODE_ENV: "production" },
      },
    );
    expect(!r.ok && r.error).toMatchObject({
      code: "conflict",
      issues: { reason: "runs_not_protected" },
    });
    const [{ n }] = await db
      .select({ n: count() })
      .from(runs)
      .where(eq(runs.ownerId, ownerId));
    expect(n).toBe(0);
  });

  it("a full run stores 8 results and changes no owner data (MB1)", async () => {
    await createPersona(db, ownerId, { name: "Wren" });
    const counts = async () =>
      Promise.all(
        [
          personas,
          memoryItems,
          personaSchedules,
          roomOutcomes,
          toolSources,
          tools,
        ].map(async (t) => {
          const [{ n }] = await db
            .select({ n: count() })
            .from(t)
            .where(eq(t.ownerId, ownerId));
          return n;
        }),
      );
    const before = await counts();
    const r = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    await runAll(r.data.runId);
    const rows = await db
      .select()
      .from(benchmarkResults)
      .where(eq(benchmarkResults.runId, r.data.runId));
    expect(rows).toHaveLength(8);
    expect(rows.every((x) => x.status === "pass")).toBe(true);
    const [run] = await db.select().from(runs).where(eq(runs.id, r.data.runId));
    expect(run?.status).toBe("complete");
    expect(await counts()).toEqual(before);
  });

  it("a replayed check stores its result once and calls the model no more (R1)", async () => {
    const r = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    await beginBenchmark(r.data.runId);
    const first = await runBenchmarkCheck(r.data.runId, "cited_answer");
    const again = await runBenchmarkCheck(r.data.runId, "cited_answer");
    expect(again).toEqual(first);
    const [b] = await db
      .select()
      .from(benchmarkRuns)
      .where(eq(benchmarkRuns.runId, r.data.runId));
    expect(b?.callsUsed).toBe(1);
    const rows = await db
      .select()
      .from(benchmarkResults)
      .where(
        and(
          eq(benchmarkResults.runId, r.data.runId),
          eq(benchmarkResults.checkId, "cited_answer"),
        ),
      );
    expect(rows).toHaveLength(1);
  });

  it("stops at the 15-call cap across the run (MB2)", async () => {
    const r = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-loop-tools" },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    await runAll(r.data.runId);
    const [b] = await db
      .select()
      .from(benchmarkRuns)
      .where(eq(benchmarkRuns.runId, r.data.runId));
    expect(b?.callsUsed).toBeLessThanOrEqual(15);
    const rows = await db
      .select()
      .from(benchmarkResults)
      .where(eq(benchmarkResults.runId, r.data.runId));
    expect(rows.some((x) => x.reason === "call cap reached")).toBe(true);
  });

  it("compares each model's latest complete run, with progress for the active one", async () => {
    const a = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    if (!a.ok) throw new Error(a.error.message);
    await runAll(a.data.runId);
    const b = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-no-cite" },
      noEngine,
    );
    if (!b.ok) throw new Error(b.error.message);
    await beginBenchmark(b.data.runId);
    await runBenchmarkCheck(b.data.runId, "cited_answer");
    const c = await getBenchmarkComparison(db, ownerId);
    if (!c.ok) throw new Error(c.error.message);
    expect(c.data.suiteVersion).toBe(SUITE_VERSION);
    expect(c.data.checks.map((x) => x.id)).toEqual(CHECKS.map((x) => x.id));
    expect(c.data.models.map((m) => [m.modelId, m.score])).toEqual([
      ["mock:bench-pass", 8],
    ]);
    expect(c.data.active).toEqual({
      runId: b.data.runId,
      modelId: "mock:bench-no-cite",
      done: 1,
    });
  });

  it("another owner sees and starts nothing of this owner's (MB4)", async () => {
    const r = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    await runAll(r.data.runId);
    const other = await seedUser("Other Owner");
    const c = await getBenchmarkComparison(db, other);
    expect(c.ok && c.data.models).toEqual([]);
    expect(c.ok && c.data.active).toBeUndefined();
    const mine = await startBenchmark(
      db,
      other,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    expect(mine.ok).toBe(true);
  });
});

/** A completed run of `modelId` for this owner, through the steps (no engine). */
async function completedRun(db: Db, ownerId: string, modelId: string) {
  const r = await startBenchmark(db, ownerId, { modelId }, noEngine);
  if (!r.ok) throw new Error(r.error.message);
  await runAll(r.data.runId);
  return r.data.runId;
}

describe("benchmark history (017 US2)", () => {
  let db: Db;
  let ownerId: string;
  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    process.env.RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR = "50";
  });

  it("lists runs newest first, 20 a page, and pages with `before`", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++)
      ids.push(await completedRun(db, ownerId, "mock:bench-pass"));
    const page = await listBenchmarkRuns(db, ownerId, {});
    if (!page.ok) throw new Error(page.error.message);
    expect(page.data.runs.map((r) => r.runId)).toEqual([...ids].reverse());
    expect(page.data.runs[0]).toMatchObject({
      modelId: "mock:bench-pass",
      status: "complete",
      score: 8,
    });
    const older = await listBenchmarkRuns(db, ownerId, {
      before: page.data.runs[0]!.createdAt,
    });
    expect(older.ok && older.data.runs.map((r) => r.runId)).toEqual([
      ids[1],
      ids[0],
    ]);
    const one = await getBenchmarkRun(db, ownerId, { runId: ids[0] });
    expect(one.ok && one.data.results).toHaveLength(8);
    const other = await getBenchmarkRun(db, await seedUser("Other"), {
      runId: ids[0],
    });
    expect(!other.ok && other.error.code).toBe("not_found");
  });

  it("marks checks that changed since the model's previous run", async () => {
    await completedRun(db, ownerId, "mock:bench-pass");
    const latest = await completedRun(db, ownerId, "mock:bench-pass");
    // The provider changed the model behind the same name: cited_answer now fails.
    await db
      .update(benchmarkResults)
      .set({ status: "fail", reason: "replied without a citation" })
      .where(
        and(
          eq(benchmarkResults.runId, latest),
          eq(benchmarkResults.checkId, "cited_answer"),
        ),
      );
    const c = await getBenchmarkComparison(db, ownerId);
    if (!c.ok) throw new Error(c.error.message);
    expect(c.data.models[0]).toMatchObject({
      runId: latest,
      score: 7,
      changes: [{ checkId: "cited_answer", from: "pass", to: "fail" }],
    });
  });

  it("deletes a run and its results only after confirming, and nothing else", async () => {
    const keep = await completedRun(db, ownerId, "mock:bench-pass");
    const gone = await completedRun(db, ownerId, "mock:bench-no-cite");
    const unconfirmed = await deleteBenchmarkRun(db, ownerId, { runId: gone });
    expect(!unconfirmed.ok && unconfirmed.error.code).toBe("invalid_input");
    const r = await deleteBenchmarkRun(db, ownerId, {
      runId: gone,
      confirm: true,
    });
    expect(r.ok).toBe(true);
    expect(
      await db
        .select()
        .from(benchmarkResults)
        .where(eq(benchmarkResults.runId, gone)),
    ).toHaveLength(0);
    expect(await db.select().from(runs).where(eq(runs.id, gone))).toHaveLength(
      0,
    );
    expect(
      await db
        .select()
        .from(benchmarkResults)
        .where(eq(benchmarkResults.runId, keep)),
    ).toHaveLength(8);
    const other = await deleteBenchmarkRun(db, await seedUser("Other"), {
      runId: keep,
      confirm: true,
    });
    expect(!other.ok && other.error.code).toBe("not_found");
  });

  it("deleting the active run stops it and frees the owner to start another", async () => {
    const cancelled: string[] = [];
    const r = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    const del = await deleteBenchmarkRun(
      db,
      ownerId,
      { runId: r.data.runId, confirm: true },
      { cancel: async (id) => void cancelled.push(id) },
    );
    expect(del.ok).toBe(true);
    expect(cancelled).toEqual([`wrun-${r.data.runId}`]);
    expect(
      (
        await startBenchmark(
          db,
          ownerId,
          { modelId: "mock:bench-pass" },
          noEngine,
        )
      ).ok,
    ).toBe(true);
  });
});

describe("make default from a benchmark (017 US3)", () => {
  let db: Db;
  let ownerId: string;
  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    process.env.RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR = "50";
  });
  const defaultModel = async () =>
    (
      await db
        .select()
        .from(workspaceSettings)
        .where(eq(workspaceSettings.ownerId, ownerId))
    )[0]?.defaultChatModel ?? null;

  it("sets the workspace default from a passing run", async () => {
    const runId = await completedRun(db, ownerId, "mock:bench-pass");
    const r = await makeDefaultFromBenchmark(db, ownerId, { runId });
    expect(r.ok && r.data.defaultChatModel).toBe("mock:bench-pass");
    expect(await defaultModel()).toBe("mock:bench-pass");
  });

  it("asks for confirmation, naming the failed core checks (SC-004)", async () => {
    const runId = await completedRun(db, ownerId, "mock:bench-no-cite");
    const r = await makeDefaultFromBenchmark(db, ownerId, { runId });
    expect(!r.ok && r.error).toMatchObject({
      code: "conflict",
      issues: {
        reason: "confirm_required",
        failedCoreChecks: ["cited_answer"],
      },
    });
    expect(await defaultModel()).toBeNull();
    const yes = await makeDefaultFromBenchmark(db, ownerId, {
      runId,
      confirm: true,
    });
    expect(yes.ok).toBe(true);
    expect(await defaultModel()).toBe("mock:bench-no-cite");
  });

  it("an errored run doesn't count as failing a core check (R5)", async () => {
    const runId = await completedRun(db, ownerId, "mock:bench-error");
    const r = await makeDefaultFromBenchmark(db, ownerId, { runId });
    expect(r.ok).toBe(true);
  });

  it("refuses a run that isn't this owner's or isn't complete", async () => {
    const runId = await completedRun(db, ownerId, "mock:bench-pass");
    const other = await makeDefaultFromBenchmark(db, await seedUser("Other"), {
      runId,
    });
    expect(!other.ok && other.error.code).toBe("not_found");
    const active = await startBenchmark(
      db,
      ownerId,
      { modelId: "mock:bench-pass" },
      noEngine,
    );
    if (!active.ok) throw new Error(active.error.message);
    const r = await makeDefaultFromBenchmark(db, ownerId, {
      runId: active.data.runId,
    });
    expect(!r.ok && r.error.code).toBe("conflict");
  });
});

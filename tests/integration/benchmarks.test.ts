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
  getBenchmarkComparison,
  startBenchmark,
  type BenchmarkDeps,
} from "@/lib/server/benchmarks/service";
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

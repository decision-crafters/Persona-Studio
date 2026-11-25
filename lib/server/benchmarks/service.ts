import "server-only";
import { z } from "zod";
import type { LanguageModel } from "ai";
import type { Db } from "../db/client";
import { fail, ok, type ActionResult } from "../actions/result";
import {
  getChatModel,
  parseModelId,
  ProviderNotConfiguredError,
} from "../ai/providers";
import { consumeRateLimit, rateLimitMessage } from "../rate-limit";
import { durableRunsAllowed } from "../runs/guard";
import { setWorkflowRunId } from "../repos/research";
import * as repo from "../repos/benchmarks";
import { logError } from "../log";
import { CHECKS, SUITE_VERSION, type CheckInfo } from "./checks";

/**
 * 017 US1 (contracts/server-actions.md): start a benchmark of one model and compare
 * models from their latest complete runs. Inputs are validated here; the run itself
 * happens in the background on the durable engine (R1).
 */
const conflict = (reason: string, message: string, extra = {}) =>
  fail("conflict", message, { reason, ...extra });

export type BenchmarkDeps = {
  /** Starts the run's workflow; tests replace it. */
  start?: (runId: string) => Promise<{ runId: string }>;
  /** Resolves the model, to check its provider is configured; tests replace it. */
  resolveModel?: (modelId: string) => Promise<LanguageModel>;
  /** The environment the self-hosting guard reads; tests replace it. */
  env?: Record<string, string | undefined>;
};

const startInput = z.object({
  modelId: z
    .string()
    .trim()
    .min(3)
    .max(200)
    .refine((id) => {
      try {
        parseModelId(id);
        return true;
      } catch {
        return false;
      }
    }),
});

export async function startBenchmark(
  db: Db,
  ownerId: string,
  raw: unknown,
  deps: BenchmarkDeps = {},
): Promise<ActionResult<{ runId: string }>> {
  const p = startInput.safeParse(raw);
  if (!p.success)
    return fail(
      "invalid_input",
      "Pick a model id like provider:model (up to 200 characters)",
    );
  const { modelId } = p.data;
  // C1: the same self-hosting guard as research and room runs.
  const allowed = durableRunsAllowed(deps.env);
  if (!allowed.ok) return conflict("runs_not_protected", allowed.reason);
  try {
    await (deps.resolveModel ?? ((id: string) => getChatModel(id)))(modelId);
  } catch (e) {
    if (e instanceof ProviderNotConfiguredError)
      return fail("provider_not_configured", e.message);
    return fail("invalid_input", "That model can't be used");
  }
  const active = await repo.activeBenchmark(db, ownerId);
  if (active)
    return conflict(
      "busy",
      "A benchmark is already running. Wait for it to finish.",
      {
        runId: active.runId,
      },
    );
  const limited = await consumeRateLimit(db, ownerId, "benchmark_run");
  if (!limited.ok)
    return fail(
      "rate_limited",
      rateLimitMessage("benchmark_run", limited.retryAfterSeconds),
    );

  let runId: string;
  try {
    ({ runId } = await repo.createBenchmarkRun(db, ownerId, {
      modelId,
      suiteVersion: SUITE_VERSION,
    }));
  } catch {
    // The one-active-benchmark index: another start got there first.
    const now = await repo.activeBenchmark(db, ownerId);
    return conflict(
      "busy",
      "A benchmark is already running. Wait for it to finish.",
      {
        runId: now?.runId,
      },
    );
  }
  try {
    const started = await (deps.start ?? startBenchmarkWorkflow)(runId);
    await setWorkflowRunId(db, ownerId, runId, started.runId);
  } catch (e) {
    logError("benchmarks.start", e, { runId });
    await repo.setBenchmarkStatus(
      db,
      runId,
      "failed",
      "The benchmark couldn't start.",
    );
    return fail("internal", "The benchmark couldn't start. Try again.");
  }
  return ok({ runId });
}

async function startBenchmarkWorkflow(runId: string) {
  const [{ start }, { benchmarkWorkflow }] = await Promise.all([
    import("workflow/api"),
    import("./workflow"),
  ]);
  return start(benchmarkWorkflow, [runId]);
}

export type ResultRow = {
  checkId: string;
  status: "pass" | "fail" | "error";
  ms: number;
  reason: string;
  excerpt: string;
};
export type ModelRow = {
  modelId: string;
  runId: string;
  runAt: string;
  /** Checks passed, out of CHECKS.length. */
  score: number;
  callsUsed: number;
  results: ResultRow[];
};
export type Comparison = {
  suiteVersion: number;
  checks: CheckInfo[];
  models: ModelRow[];
  active?: { runId: string; modelId: string; done: number };
};

/** Each model's latest complete run in this suite version, best score first. */
export async function getBenchmarkComparison(
  db: Db,
  ownerId: string,
): Promise<ActionResult<Comparison>> {
  const done = await repo.completedRuns(db, ownerId, SUITE_VERSION);
  const latest = new Map<string, (typeof done)[number]>();
  for (const r of done) if (!latest.has(r.modelId)) latest.set(r.modelId, r);
  const picked = [...latest.values()];
  const rows = await repo.resultsForRuns(
    db,
    ownerId,
    picked.map((r) => r.runId),
  );
  const order = new Map(CHECKS.map((c, i) => [c.id as string, i]));
  const models: ModelRow[] = picked
    .map((r) => {
      const results = rows
        .filter((x) => x.runId === r.runId)
        .sort(
          (a, b) => (order.get(a.checkId) ?? 99) - (order.get(b.checkId) ?? 99),
        )
        .map(({ checkId, status, ms, reason, excerpt }) => ({
          checkId,
          status,
          ms,
          reason,
          excerpt,
        }));
      return {
        modelId: r.modelId,
        runId: r.runId,
        runAt: (r.finishedAt ?? new Date(0)).toISOString(),
        score: results.filter((x) => x.status === "pass").length,
        callsUsed: r.callsUsed,
        results,
      };
    })
    .sort((a, b) => b.score - a.score || a.modelId.localeCompare(b.modelId));
  const active = await repo.activeBenchmark(db, ownerId);
  return ok({
    suiteVersion: SUITE_VERSION,
    checks: [...CHECKS],
    models,
    ...(active
      ? {
          active: {
            runId: active.runId,
            modelId: active.modelId,
            done: (await repo.listResults(db, active.runId)).length,
          },
        }
      : {}),
  });
}

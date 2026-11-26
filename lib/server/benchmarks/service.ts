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
import { setDefaultChatModel } from "../settings-service";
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
  /** Cancels a run's workflow; tests replace it. */
  cancel?: (workflowRunId: string) => Promise<void>;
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
export type Change = {
  checkId: string;
  from: ResultRow["status"];
  to: ResultRow["status"];
};
export type ModelRow = {
  modelId: string;
  runId: string;
  runAt: string;
  /** Checks passed, out of CHECKS.length. */
  score: number;
  callsUsed: number;
  results: ResultRow[];
  /** US2: checks whose pass/not-pass changed since this model's previous run. */
  changes: Change[];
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
  const previous = new Map<string, (typeof done)[number]>();
  for (const r of done)
    if (!latest.has(r.modelId)) latest.set(r.modelId, r);
    else if (!previous.has(r.modelId)) previous.set(r.modelId, r);
  const picked = [...latest.values()];
  const rows = await repo.resultsForRuns(db, ownerId, [
    ...picked.map((r) => r.runId),
    ...[...previous.values()].map((r) => r.runId),
  ]);
  const statusIn = (runId: string, checkId: string) =>
    rows.find((x) => x.runId === runId && x.checkId === checkId)?.status;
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
      const prev = previous.get(r.modelId);
      const changes: Change[] = prev
        ? results.flatMap((x) => {
            const before = statusIn(prev.runId, x.checkId);
            return before && (before === "pass") !== (x.status === "pass")
              ? [{ checkId: x.checkId, from: before, to: x.status }]
              : [];
          })
        : [];
      return {
        modelId: r.modelId,
        runId: r.runId,
        runAt: (r.finishedAt ?? new Date(0)).toISOString(),
        score: results.filter((x) => x.status === "pass").length,
        callsUsed: r.callsUsed,
        results,
        changes,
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

export type RunSummary = {
  runId: string;
  modelId: string;
  status: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  score: number;
  callsUsed: number;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** US2: the owner's runs, newest first (20 a page), optionally for one model. */
export async function listBenchmarkRuns(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ runs: RunSummary[] }>> {
  const p = z
    .object({
      modelId: z.string().max(200).optional(),
      before: z.string().datetime().optional(),
    })
    .safeParse(raw ?? {});
  if (!p.success) return fail("invalid_input", "Invalid filter");
  const list = await repo.listRuns(db, ownerId, {
    modelId: p.data.modelId,
    before: p.data.before ? new Date(p.data.before) : undefined,
  });
  const results = await repo.resultsForRuns(
    db,
    ownerId,
    list.map((r) => r.runId),
  );
  return ok({
    runs: list.map((r) => ({
      runId: r.runId,
      modelId: r.modelId,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      startedAt: iso(r.startedAt),
      finishedAt: iso(r.finishedAt),
      score: results.filter((x) => x.runId === r.runId && x.status === "pass")
        .length,
      callsUsed: r.callsUsed,
    })),
  });
}

/** One run with its results, in check order. */
export async function getBenchmarkRun(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ run: RunSummary; results: ResultRow[] }>> {
  const p = z.object({ runId: z.string().min(1).max(100) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid run");
  const r = await repo.getOwnedRun(db, ownerId, p.data.runId);
  if (!r) return fail("not_found", "That benchmark run doesn't exist");
  const order = new Map(CHECKS.map((c, i) => [c.id as string, i]));
  const results = (await repo.listResults(db, r.runId))
    .sort((a, b) => (order.get(a.checkId) ?? 99) - (order.get(b.checkId) ?? 99))
    .map(({ checkId, status, ms, reason, excerpt }) => ({
      checkId,
      status,
      ms,
      reason,
      excerpt,
    }));
  return ok({
    run: {
      runId: r.runId,
      modelId: r.modelId,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      startedAt: iso(r.startedAt),
      finishedAt: iso(r.finishedAt),
      score: results.filter((x) => x.status === "pass").length,
      callsUsed: r.callsUsed,
    },
    results,
  });
}

/** US2: deletes a run and its results (confirmed); an active run is stopped first. */
export async function deleteBenchmarkRun(
  db: Db,
  ownerId: string,
  raw: unknown,
  deps: BenchmarkDeps = {},
): Promise<ActionResult<Record<string, never>>> {
  const p = z
    .object({ runId: z.string().min(1).max(100), confirm: z.literal(true) })
    .safeParse(raw);
  if (!p.success)
    return fail("invalid_input", "Confirm to delete this benchmark run");
  const r = await repo.getOwnedRun(db, ownerId, p.data.runId);
  if (!r) return fail("not_found", "That benchmark run doesn't exist");
  if (r.active && r.workflowRunId) {
    try {
      await (deps.cancel ?? cancelBenchmarkWorkflow)(r.workflowRunId);
    } catch (e) {
      // The run is deleted anyway; a step that still runs finds no run and stops.
      logError("benchmarks.cancel", e, { runId: r.runId });
    }
  }
  await repo.deleteRun(db, ownerId, r.runId);
  return ok({});
}

async function cancelBenchmarkWorkflow(workflowRunId: string) {
  const { getRun } = await import("workflow/api");
  await getRun(workflowRunId).cancel({ cancelReason: "Deleted by the owner" });
}

/**
 * US3 (R7, SC-004): makes a run's model the workspace default. If the run failed a core
 * check, the owner must confirm; the server enforces it. Errors aren't failures (R5).
 */
export async function makeDefaultFromBenchmark(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ defaultChatModel: string }>> {
  const p = z
    .object({
      runId: z.string().min(1).max(100),
      confirm: z.literal(true).optional(),
    })
    .safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid run");
  const r = await repo.getOwnedRun(db, ownerId, p.data.runId);
  if (!r) return fail("not_found", "That benchmark run doesn't exist");
  if (r.status !== "complete")
    return conflict("not_complete", "Wait for the benchmark to finish first.");
  const core = new Set(CHECKS.filter((c) => c.core).map((c) => c.id as string));
  const failedCoreChecks = (await repo.listResults(db, r.runId))
    .filter((x) => core.has(x.checkId) && x.status === "fail")
    .map((x) => x.checkId)
    .sort(
      (a, b) =>
        CHECKS.findIndex((c) => c.id === a) -
        CHECKS.findIndex((c) => c.id === b),
    );
  if (failedCoreChecks.length && !p.data.confirm)
    return conflict(
      "confirm_required",
      `This model failed core checks: ${failedCoreChecks.join(", ")}. Make it the default anyway?`,
      { failedCoreChecks },
    );
  const set = await setDefaultChatModel(db, ownerId, { model: r.modelId });
  if (!set.ok) return set;
  return ok({ defaultChatModel: r.modelId });
}

import { getDb } from "../db/client";
import { getChatModel } from "../ai/providers";
import * as repo from "../repos/benchmarks";
import { CHECKS, type CheckId } from "./checks";
import { CALL_CAP, runCheck, type CheckResult } from "./run-check";

/**
 * 017 R1: the benchmark workflow's steps. Each takes the run id only (no owner input, no
 * model or secrets as step arguments) and reads what it needs from the database. A
 * replayed step returns the stored result and calls no model again.
 */
export async function beginBenchmark(
  runId: string,
): Promise<{ skip: true } | { skip: false }> {
  const db = await getDb();
  const row = await repo.getBenchmarkRunById(db, runId);
  if (!row || (row.run.status !== "queued" && row.run.status !== "running"))
    return { skip: true };
  if (row.run.status === "queued")
    await repo.setBenchmarkStatus(db, runId, "running");
  return { skip: false };
}

type Stored = Omit<CheckResult, "checkId"> & { checkId: string };

export async function runBenchmarkCheck(
  runId: string,
  checkId: CheckId,
): Promise<Stored> {
  const db = await getDb();
  const row = await repo.getBenchmarkRunById(db, runId);
  if (!row) throw new Error("Benchmark run not found");
  const existing = (await repo.listResults(db, runId)).find(
    (r) => r.checkId === checkId,
  );
  const shape = (r: Stored): Stored => ({
    checkId: r.checkId,
    status: r.status,
    ms: r.ms,
    reason: r.reason,
    excerpt: r.excerpt,
    calls: r.calls,
  });
  if (existing) return shape(existing);
  const remaining = CALL_CAP - row.bench.callsUsed;
  let result: Stored;
  if (remaining <= 0)
    result = {
      checkId,
      status: "error",
      ms: 0,
      reason: "call cap reached",
      excerpt: "",
      calls: 0,
    };
  else {
    try {
      const model = await getChatModel(row.bench.modelId);
      result = await runCheck(model, checkId, { cap: remaining });
    } catch (e) {
      // The model couldn't be resolved (for example its key was removed after the start).
      result = {
        checkId,
        status: "error",
        ms: 0,
        reason: (e as Error).message.slice(0, 300),
        excerpt: "",
        calls: 0,
      };
    }
  }
  await repo.recordResult(db, row.bench.ownerId, runId, result);
  const stored = (await repo.listResults(db, runId)).find(
    (r) => r.checkId === checkId,
  );
  return shape(stored ?? result);
}

export async function finishBenchmark(runId: string) {
  const db = await getDb();
  const row = await repo.getBenchmarkRunById(db, runId);
  if (!row || row.run.status === "complete") return;
  const done = await repo.listResults(db, runId);
  const complete = CHECKS.every((c) => done.some((r) => r.checkId === c.id));
  await repo.setBenchmarkStatus(
    db,
    runId,
    complete ? "complete" : "failed",
    complete ? undefined : "The run stopped before every check finished.",
  );
}

export async function failBenchmark(runId: string, message: string) {
  const db = await getDb();
  await repo.setBenchmarkStatus(db, runId, "failed", message.slice(0, 300));
}

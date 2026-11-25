/**
 * Durable step wrappers for the benchmark workflow (017 R1). Each imports its
 * implementation inside the `"use step"` body, so the workflow sandbox never bundles the
 * database, model providers or Node-only modules. Arguments are ids only.
 */
import type { CheckId } from "./checks";

export async function beginBenchmarkDurable(runId: string) {
  "use step";
  return (await import("./steps")).beginBenchmark(runId);
}
export async function runBenchmarkCheckDurable(
  runId: string,
  checkId: CheckId,
) {
  "use step";
  return (await import("./steps")).runBenchmarkCheck(runId, checkId);
}
// A check calls a model at most once per attempt; a retry finds the stored result.
runBenchmarkCheckDurable.maxRetries = 1;
export async function finishBenchmarkDurable(runId: string) {
  "use step";
  return (await import("./steps")).finishBenchmark(runId);
}
export async function failBenchmarkDurable(runId: string, message: string) {
  "use step";
  return (await import("./steps")).failBenchmark(runId, message);
}

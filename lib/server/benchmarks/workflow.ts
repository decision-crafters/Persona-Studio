import { CHECKS } from "./checks";
import {
  beginBenchmarkDurable,
  failBenchmarkDurable,
  finishBenchmarkDurable,
  runBenchmarkCheckDurable,
} from "./workflow-steps";

/**
 * A model benchmark run (017 US1, R1): the eight checks in order, one durable step each,
 * so the run goes on after the owner leaves the page and survives a restart. Every model
 * call happens in a step; the arguments are ids.
 */
export async function benchmarkWorkflow(runId: string) {
  "use workflow";
  const begun = await beginBenchmarkDurable(runId);
  if (begun.skip) return { skipped: true };
  try {
    for (const check of CHECKS) await runBenchmarkCheckDurable(runId, check.id);
    await finishBenchmarkDurable(runId);
    return { status: "complete" as const };
  } catch (e) {
    await failBenchmarkDurable(runId, String((e as Error)?.message ?? e));
    return { status: "failed" as const };
  }
}

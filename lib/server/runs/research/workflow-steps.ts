/**
 * Durable step wrappers for the research workflow (007 contracts/run-engine.md). Each
 * imports the implementation dynamically inside its "use step" body, so the workflow
 * sandbox bundle never includes the database, Blob or Node-only modules (007 spike).
 * Arguments are ids and model-chosen inputs only (research R2).
 */
export async function beginRunDurable(runId: string) {
  "use step";
  return (await import("./steps")).beginRun(runId);
}
export async function searchDurable(
  runId: string,
  toolCallId: string,
  input: Record<string, unknown>,
) {
  "use step";
  return (await import("./steps")).searchStep(runId, toolCallId, input);
}
export async function readPageDurable(
  runId: string,
  toolCallId: string,
  input: { url: string },
) {
  "use step";
  return (await import("./steps")).readPageStep(runId, toolCallId, input);
}
export async function takeNoteDurable(
  runId: string,
  toolCallId: string,
  input: { pageId: string; quote: string; note?: string },
) {
  "use step";
  return (await import("./steps")).takeNoteStep(runId, toolCallId, input);
}
export async function runStateDurable(runId: string) {
  "use step";
  return (await import("./steps")).runState(runId);
}
export async function composeBriefDurable(
  runId: string,
  opts: { incomplete: boolean },
) {
  "use step";
  return (await import("./steps")).composeBrief(runId, opts);
}
export async function finishRunDurable(
  runId: string,
  status: "complete" | "stopped",
) {
  "use step";
  return (await import("./steps")).finishRun(runId, status);
}
export async function failRunDurable(runId: string, message: string) {
  "use step";
  return (await import("./steps")).failRun(runId, message);
}

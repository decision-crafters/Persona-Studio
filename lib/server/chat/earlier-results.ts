import type { ToolResultForCitation } from "../ai/citations";
import type { ToolCallRow } from "../repos/tool-calls";

/**
 * A reply waits for an approval and resumes in a new request, which knew only the calls it
 * ran itself: what the reply had looked up before could no longer be cited (constitution
 * III). This brings those results back from the server's own rows, never from the client
 * or the message: the reply's own completed calls, with the label the model saw.
 */
const LABEL = /^T[1-9]\d{0,2}$/;

/** The first label none of `used` has: places in the reply don't decide it. */
export function nextLabel(used: Iterable<string>): string {
  const taken = new Set(used);
  let n = 1;
  while (taken.has(`T${n}`)) n++;
  return `T${n}`;
}

export function earlierResults(
  parts: readonly { type: string; toolCallId?: string }[],
  rows: readonly Pick<
    ToolCallRow,
    "id" | "messageId" | "personaId" | "status" | "result"
  >[],
  ctx: {
    messageId: string;
    personaId: string;
    /** The row of a call in this conversation. */
    rowId: (toolCallId: string) => string;
  },
): { labels: Map<string, string>; executed: ToolResultForCitation[] } {
  const calls = parts.flatMap((p) =>
    p.type === "dynamic-tool" && p.toolCallId ? [p.toolCallId] : [],
  );
  const byId = new Map(
    rows
      .filter(
        (r) =>
          r.messageId === ctx.messageId &&
          r.personaId === ctx.personaId &&
          r.status === "completed",
      )
      .map((r) => [r.id, r]),
  );
  const labels = new Map<string, string>();
  const executed: ToolResultForCitation[] = [];
  const used = new Set<string>();
  for (const call of calls) {
    const id = ctx.rowId(call);
    const result = byId.get(id)?.result as {
      citation?: unknown;
      tool?: unknown;
      source?: unknown;
      content?: unknown;
    } | null;
    const label = result?.citation;
    if (typeof label !== "string" || !LABEL.test(label) || used.has(label))
      continue;
    if (typeof result?.content !== "string" || !result.content) continue;
    used.add(label);
    labels.set(call, label);
    executed.push({
      label,
      toolCallId: id,
      sourceTitle: `${String(result.tool)} · ${String(result.source)}`,
      text: result.content,
    });
  }
  // The others (waiting, declined, failed) get labels nothing has shown the model.
  for (const call of calls)
    if (!labels.has(call)) labels.set(call, nextLabel(labels.values()));
  return { labels, executed };
}

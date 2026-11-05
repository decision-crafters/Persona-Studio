import { z } from "zod";

/**
 * Memory state machine (T088; FR-026, FR-027, SC-012; data-model.md `memory_items`).
 *
 *   proposed ──accept(text?)──▶ accepted ──edit──▶ accepted
 *   proposed ──reject──▶ rejected (terminal)
 *   accepted ──delete──▶ deleted (kept, never used again; roadmap C-12)
 *
 * Pure, so the repository, the service and the UI agree on what is allowed.
 */
export type MemoryStatus = "proposed" | "accepted" | "rejected" | "deleted";
export type MemoryAction =
  | { type: "accept"; text?: string }
  | { type: "reject" }
  | { type: "edit"; text: string }
  | { type: "delete" };
export type Transition =
  | { ok: true; status: MemoryStatus; text?: string }
  | { ok: false; code: "conflict" | "invalid_input"; message: string };

export const MEMORY_TEXT_MAX = 500;

const FROM: Record<MemoryAction["type"], MemoryStatus> = {
  accept: "proposed",
  reject: "proposed",
  edit: "accepted",
  delete: "accepted",
};
const TO: Record<MemoryAction["type"], MemoryStatus> = {
  accept: "accepted",
  reject: "rejected",
  edit: "accepted",
  delete: "deleted",
};

/** Normalizes memory text; null when it is empty or too long. */
export function cleanMemoryText(text: string): string | null {
  const t = text.trim().replace(/\s+/g, " ");
  return t && t.length <= MEMORY_TEXT_MAX ? t : null;
}

/** The next state for an action, or why it is refused. `proposedText` is the accept default. */
export function transition(
  current: MemoryStatus,
  action: MemoryAction,
  proposedText?: string,
): Transition {
  if (current !== FROM[action.type])
    return {
      ok: false,
      code: "conflict",
      message:
        current === "proposed"
          ? "This memory hasn't been accepted."
          : "This memory was already decided.",
    };
  if (action.type === "reject" || action.type === "delete")
    return { ok: true, status: TO[action.type] };
  const raw = action.text ?? proposedText ?? "";
  const text = cleanMemoryText(raw);
  if (!text)
    return {
      ok: false,
      code: "invalid_input",
      message: `A memory needs 1 to ${MEMORY_TEXT_MAX} characters.`,
    };
  return { ok: true, status: TO[action.type], text };
}

const memoryId = z.string().min(1).max(100);
const memoryText = z.string().min(1).max(MEMORY_TEXT_MAX);

/** One proposal per call: there is no bulk accept (C-02). Edited text goes with accept only. */
export const decideInputSchema = z.discriminatedUnion("decision", [
  z.strictObject({
    memoryId,
    decision: z.literal("accept"),
    text: memoryText.optional(),
  }),
  z.strictObject({ memoryId, decision: z.literal("reject") }),
]);
export const editInputSchema = z.strictObject({ memoryId, text: memoryText });
export const deleteInputSchema = z.strictObject({ memoryId });

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
const STOP = new Set(["the", "user", "and", "for", "with", "that", "when"]);

/** "Similar memory exists" (spec edge case): one memory's key words mostly cover the other's. */
export function isSimilarMemory(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / Math.min(x.size, y.size) >= 0.8;
}

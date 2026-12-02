import type { PersonaUIMessage } from "./types";

/**
 * What an open room page makes of the server's view of its round (#77): it asks again
 * while a round is open, so a card decided elsewhere, a turn that was cut off or a round
 * that ended shows without a reload.
 */
export const ROUND_POLL_MS = 5_000;

const RANK: Record<string, number> = {
  "input-streaming": 0,
  "input-available": 1,
  "approval-requested": 2,
  "approval-responded": 3,
  "output-available": 4,
  "output-error": 4,
  "output-denied": 4,
};

/**
 * Whether the server's saved reply should replace the one shown. Never over a decision
 * made here and not sent yet: no call may be further along here than there.
 */
export function serverAhead(
  local: PersonaUIMessage | undefined,
  server: PersonaUIMessage | undefined,
): boolean {
  if (!server) return false;
  if (!local) return true;
  // Another reply took the slot (it was cut off here and marked as not answered).
  if (local.id !== server.id) return true;
  const calls = (m: PersonaUIMessage) =>
    new Map(
      m.parts.flatMap((p) =>
        p.type === "dynamic-tool" ? [[p.toolCallId, RANK[p.state] ?? 0]] : [],
      ),
    );
  const here = calls(local);
  const there = calls(server);
  for (const [id, rank] of here) if ((there.get(id) ?? -1) < rank) return false;
  for (const [id, rank] of there) if (rank > (here.get(id) ?? -1)) return true;
  return server.parts.length > local.parts.length;
}

export type Refusal = {
  /** `wait`: another speaker is first. `elsewhere`: it runs, ran or ended elsewhere. */
  kind: "wait" | "elsewhere" | "failed";
  message: string;
};

const KINDS: Record<string, Refusal["kind"]> = {
  not_your_turn: "wait",
  turn_already_taken: "elsewhere",
  round_not_running: "elsewhere",
};

/** A refused turn's reason: the SDK gives the response's body as the error's message. */
export function refusal(raw: string): Refusal {
  const unknown = "The reply couldn’t be made.";
  if (!/^\s*[{<[]/.test(raw)) return { kind: "failed", message: raw };
  try {
    const { code, message } = (
      JSON.parse(raw) as { error?: { code?: unknown; message?: unknown } }
    ).error!;
    return {
      kind: KINDS[String(code)] ?? "failed",
      message: typeof message === "string" && message ? message : unknown,
    };
  } catch {
    return { kind: "failed", message: unknown };
  }
}

export type TurnSlotState =
  "waiting" | "running" | "approval" | "elsewhere" | "finished" | "failed";

/** One speaker's turn on the page. */
export function slotState(input: {
  busy: boolean;
  refused: Refusal | null;
  reply: PersonaUIMessage | undefined;
}): TurnSlotState {
  const { busy, refused, reply } = input;
  const tools = (reply?.parts ?? []).flatMap((p) =>
    p.type === "dynamic-tool" ? [p.state] : [],
  );
  if (busy) return "running";
  if (refused && refused.kind !== "failed" && !reply)
    return refused.kind === "wait" ? "waiting" : "elsewhere";
  if (refused || reply?.metadata?.status === "failed") return "failed";
  if (!reply) return "waiting";
  if (tools.includes("approval-requested")) return "approval";
  // Decided here and about to be sent, or decided elsewhere and running there: not
  // finished, or the round would look done for a moment and start closing.
  if (tools.includes("approval-responded")) return "running";
  return "finished";
}

export type SlotSummary = {
  name: string;
  state: TurnSlotState;
};

const names = (all: string[]) =>
  all.length < 2
    ? (all[0] ?? "")
    : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;

/** The round's clock, and what it waits for, in words (the clock isn't announced). */
export function roundText(input: {
  elapsedMs: number;
  slots: readonly SlotSummary[];
}): { clock: string; waiting: string } {
  const minutes = Math.floor(input.elapsedMs / 60_000);
  const hours = Math.floor(minutes / 60);
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const long =
    minutes < 1
      ? "less than a minute"
      : hours
        ? unit(hours, "hour")
        : unit(minutes, "minute");
  const of = (state: SlotSummary["state"]) =>
    input.slots.filter((s) => s.state === state).map((s) => s.name);
  const cards = of("approval");
  const running = of("running");
  const elsewhere = of("elsewhere");
  const are = (n: string[]) => `${names(n)} ${n.length > 1 ? "are" : "is"}`;
  const waiting = cards.length
    ? cards.length === 1
      ? `Waiting for your decision on ${cards[0]}’s card.`
      : `Waiting for your decision on the cards of ${names(cards)}.`
    : running.length
      ? `${are(running)} answering.`
      : elsewhere.length
        ? `${are(elsewhere)} answering in another page, or ${elsewhere.length > 1 ? "were" : "was"} cut off. If nothing comes, the round goes on without ${elsewhere.length > 1 ? "them" : "it"} after about 6 minutes.`
        : "";
  return { clock: `Round running for ${long}.`, waiting };
}

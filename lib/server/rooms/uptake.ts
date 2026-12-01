import { createHash } from "node:crypto";
import { stripMarkers } from "@/lib/chat/markers";
import {
  MOVES,
  type Move,
  type UptakeHeader,
  type UptakeNote,
} from "@/lib/chat/uptake-header";
import type { TurnKind } from "./speakers";

/**
 * 021 mandatory uptake: the rules, pure and deterministic (contracts/uptake.md). A model
 * writes a header; only these rules decide whether it counts. Nothing here can hold, fail
 * or end a round (FR-006), and nothing in a header is evidence (FR-008).
 */

/**
 * Whether the setting can be turned on and is shown (plan D6). True since the owner's
 * recorded reviews of #54 and #58. New rooms are on (T030); rooms
 * from before are off until the owner turns them on. Setting
 * it to false turns uptake off for every new round, whatever a room's own setting.
 */
export const ROOM_UPTAKE_READY: boolean = true;

/** What the room's switch may do: nothing, or only turn it off while the gate is false. */
export type UptakeSwitch = "on-off" | "off-only" | null;

export type { Move, UptakeNote };

export type Uptake = {
  turn: string;
  messageId: string;
  quote: string;
  move: Move;
  restatement: string;
  supported: boolean;
};

export type Correction = { messageId: string; text: string };

const QUOTE_MIN = 3;
// Raised after the 2026-12-01 trial, where two of seven replies were over 300 and 400.
const QUOTE_MAX = 600;
const TEXT_MAX = 800;
/** Most restatements one reply is shown, and corrections it may make (FR-010). */
export const MAX_RESTATEMENTS = 3;

/** A reply's id in every member's view: stable, and nothing but an identity. */
export const turnId = (messageId: string) =>
  `t-${createHash("sha256").update(messageId).digest("hex").slice(0, 16)}`;

/** Text as compared: no citation marks, single spaces, straight quotes. */
const fold = (text: string) =>
  stripMarkers(text)
    // A member sees others' replies escaped, and may quote them either way.
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    // A removed mark leaves the space before it: "here [1], at" reads "here, at".
    .replace(/ (?=[.,;:!?])/g, "")
    .trim();

/**
 * The rounds of `roundId`'s sequence: from the latest message round at or before it to
 * the one before the next. A run's first round is a message round and its later ones
 * aren't, so a run is one sequence. `rounds` is in order.
 */
export function sequenceRoundIds(
  rounds: readonly { id: string; kind: "message" | "discuss" }[],
  roundId: string,
): Set<string> {
  const at = rounds.findIndex((r) => r.id === roundId);
  if (at < 0) return new Set();
  let start = at;
  while (start > 0 && rounds[start].kind !== "message") start--;
  let end = at + 1;
  while (end < rounds.length && rounds[end].kind !== "message") end++;
  return new Set(rounds.slice(start, end).map((r) => r.id));
}

/** Whether a turn is asked for an uptake (spec Terms). */
export function uptakeDue(input: {
  /** The round's own setting, never the room's (D8). */
  uptake: boolean;
  kind: "message" | "discuss";
  style: "independent" | "in_turn";
  turn: TurnKind;
  /** Other members' completed replies in this sequence that the speaker can see. */
  visible: number;
}): boolean {
  const sequential = input.kind === "discuss" || input.style === "in_turn";
  return (
    input.uptake && sequential && input.turn !== "open" && input.visible > 0
  );
}

/** A reply the speaker can see, or its own. */
export type VisibleTurn = {
  messageId: string;
  authorId: string | null;
  /** Its text, with its own header removed. */
  prose: string;
  inSequence: boolean;
  completed: boolean;
};

export function validateUptake(
  header: UptakeHeader | null,
  ctx: {
    due: boolean;
    speakerId: string;
    turns: readonly VisibleTurn[];
    /** The reply's own text. */
    prose: string;
    /** The reply is grounded, or had covering passages or tool results (FR-009). */
    hasSupport: boolean;
  },
): { uptake: Uptake | null; notes: UptakeNote[] } {
  const none = (...notes: UptakeNote[]) => ({ uptake: null, notes });
  const to = header?.respondsTo;
  if (!header || !to) return ctx.due ? none("missing") : none();
  // A header with no reply under it is form only; the turn core notes it.
  if (!ctx.prose.trim()) return none();
  const { move, restatement } = header;
  if (!move || !restatement) return none("incomplete");
  const target = ctx.turns.find((t) => turnId(t.messageId) === to.turn);
  if (target && target.authorId === ctx.speakerId) return none("own-turn");
  if (!target?.completed) return none("unknown-turn");
  if (!target.inSequence) return none("not-in-sequence");
  if (to.quote.length > QUOTE_MAX || restatement.length > TEXT_MAX)
    return none("too-long");
  const quote = fold(to.quote);
  if (quote.length < QUOTE_MIN || !fold(target.prose).includes(quote))
    return none("quote-not-found");
  const known = MOVES.find((m) => m === move);
  if (!known) return none("unknown-move");
  if (fold(restatement).toLowerCase() === quote.toLowerCase())
    return none("restatement-repeats-quote");
  const supported =
    ctx.hasSupport ||
    known === "clarify" ||
    known === "concede" ||
    (known === "challenge" && ctx.prose.includes("?"));
  return {
    uptake: {
      turn: to.turn,
      messageId: target.messageId,
      quote: to.quote,
      move: known,
      restatement,
      supported,
    },
    notes: supported ? [] : ["unsupported-move"],
  };
}

/**
 * FR-010, FR-011: the corrections that count. Anything that looks like an attempt and
 * can't be matched to a shown restatement leaves them all unconfirmed ("all"), so a
 * wrong restatement never passes as let stand.
 */
export function validateCorrections(
  header: UptakeHeader | null,
  ctx: {
    speakerId: string;
    /** The replies whose uptakes this reply was shown. */
    shown: readonly string[];
    uptakes: readonly { messageId: string; targetAuthorId: string | null }[];
    prose: string;
  },
): {
  corrections: Correction[];
  unread: string[] | "all";
  notes: UptakeNote[];
} {
  const corrections: Correction[] = [];
  const unread = new Set<string>();
  const notes = new Set<UptakeNote>();
  let all = false;
  for (const [i, c] of (header?.corrections ?? []).entries()) {
    const shown = ctx.shown.find((id) => turnId(id) === c.turn);
    if (!shown) {
      const other = ctx.uptakes.find((u) => turnId(u.messageId) === c.turn);
      notes.add(
        !other
          ? "correction-unreadable"
          : other.targetAuthorId === ctx.speakerId
            ? "correction-not-shown"
            : "correction-not-yours",
      );
      all = true;
    } else if (corrections.some((k) => k.messageId === shown)) {
      notes.add("correction-unreadable"); // the first one counts
    } else if (!c.text || c.text.length > TEXT_MAX) {
      unread.add(shown);
      notes.add("correction-unreadable");
    } else if (i >= MAX_RESTATEMENTS) {
      unread.add(shown);
      notes.add("correction-unreadable");
    } else corrections.push({ messageId: shown, text: c.text });
  }
  for (const c of corrections) unread.delete(c.messageId);
  if (ctx.shown.length && /^[ \t]*correction:/im.test(ctx.prose)) {
    notes.add("correction-unreadable");
    all = true;
  }
  return { corrections, unread: all ? "all" : [...unread], notes: [...notes] };
}

/**
 * FR-018: whether to suggest Discuss: the room's latest round is the owner's, independent
 * and complete, and at least two members answered. It starts nothing by itself.
 */
export function suggestsDiscuss(input: {
  uptake: boolean;
  rounds: readonly {
    id: string;
    kind: "message" | "discuss";
    style: "independent" | "in_turn";
    status: "running" | "complete" | "stopped";
    /** Set for a run's round, and kept when the run is deleted. */
    runPosition: number | null;
  }[];
  replies: readonly {
    roundId: string | null;
    authorId: string | null;
    completed: boolean;
    hasText: boolean;
  }[];
}): boolean {
  const last = input.rounds.at(-1);
  if (
    !input.uptake ||
    !last ||
    last.kind !== "message" ||
    last.style !== "independent" ||
    last.status !== "complete" ||
    last.runPosition !== null
  )
    return false;
  const authors = new Set(
    input.replies
      .filter(
        (r) => r.roundId === last.id && r.authorId && r.completed && r.hasText,
      )
      .map((r) => r.authorId),
  );
  return authors.size >= 2;
}

/**
 * Whether a reply says anything, so it can be taken up, and can let a restatement stand:
 * complete, with nothing waiting, and with text or a correction. An empty reply is
 * silence, and silence accepts nothing (FR-011).
 */
export function counts(
  parts: readonly unknown[],
  meta:
    | {
        status: "complete" | "stopped" | "failed";
        corrections?: readonly Correction[];
      }
    | null
    | undefined,
): boolean {
  const list = parts as { type?: string; text?: string; state?: string }[];
  return (
    meta?.status === "complete" &&
    !list.some(
      (p) => p.type === "dynamic-tool" && p.state === "approval-requested",
    ) &&
    (list.some((p) => p.type === "text" && !!p.text?.trim()) ||
      !!meta.corrections?.length)
  );
}

/** A reply in a sequence, with what it recorded; in order. */
export type SequenceReply = {
  messageId: string;
  authorId: string | null;
  completed: boolean;
  uptake?: { messageId: string };
  restatementsShown?: readonly string[];
  corrections?: readonly Correction[];
  correctionsUnread?: readonly string[] | "all";
};

/** The first completed reply of the original author that was shown the restatement. */
function decidingReply(
  messageId: string,
  replies: readonly SequenceReply[],
): SequenceReply | undefined {
  const target = replies.find((r) => r.messageId === messageId)?.uptake;
  const author = replies.find(
    (r) => r.messageId === target?.messageId,
  )?.authorId;
  if (!author) return undefined;
  return replies.find(
    (r) =>
      r.completed &&
      r.authorId === author &&
      r.restatementsShown?.includes(messageId),
  );
}

/**
 * FR-011: decided once, by the first completed reply of the original author that was
 * shown the restatement. Null when the reply has no uptake.
 */
export function uptakeState(
  messageId: string,
  replies: readonly SequenceReply[],
): "unconfirmed" | "uncorrected" | "corrected" | null {
  const target = replies.find((r) => r.messageId === messageId)?.uptake;
  if (!target) return null;
  const decider = decidingReply(messageId, replies);
  if (!decider) return "unconfirmed";
  if (decider.corrections?.some((c) => c.messageId === messageId))
    return "corrected";
  const unread = decider.correctionsUnread;
  return unread === "all" || unread?.includes(messageId)
    ? "unconfirmed"
    : "uncorrected";
}

/** Every recorded uptake's state, by reply id, and its correction (FR-013). */
export function uptakeStates(
  replies: readonly SequenceReply[],
): Record<
  string,
  { state: "unconfirmed" | "uncorrected" | "corrected"; correction?: string }
> {
  const out: ReturnType<typeof uptakeStates> = {};
  for (const r of replies) {
    const state = uptakeState(r.messageId, replies);
    if (!state) continue;
    const correction =
      state === "corrected"
        ? decidingReply(r.messageId, replies)?.corrections?.find(
            (c) => c.messageId === r.messageId,
          )?.text
        : undefined;
    out[r.messageId] = { state, ...(correction ? { correction } : {}) };
  }
  return out;
}

/** FR-010: the uptakes of its replies a member is shown next, oldest first. */
export function pendingRestatements(
  speakerId: string,
  replies: readonly SequenceReply[],
): string[] {
  const mine = new Set(
    replies.filter((r) => r.authorId === speakerId).map((r) => r.messageId),
  );
  const shown = new Set(
    replies
      .filter((r) => r.authorId === speakerId && r.completed)
      .flatMap((r) => r.restatementsShown ?? []),
  );
  return replies
    .filter(
      (r) =>
        r.completed &&
        r.uptake &&
        mine.has(r.uptake.messageId) &&
        !shown.has(r.messageId),
    )
    .map((r) => r.messageId)
    .slice(0, MAX_RESTATEMENTS);
}

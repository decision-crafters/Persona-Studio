import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { roomRounds, rooms } from "@/lib/server/db/schema";
import { listMessages } from "@/lib/server/repos/conversations";
import {
  getRoomConversation,
  getRoomRow,
  getRoundRow,
  listMembers,
} from "@/lib/server/repos/rooms";
import * as repo from "@/lib/server/repos/room-runs";
import { draftOutcome } from "../outcomes";
import { slotMessages, startRound } from "../rounds";
import { runRoomTurn } from "../turn";
import { roomsEnabled } from "../service";
import type { Slot } from "../speakers";
import { roundPlan, type RunEndReason, type RunState } from "./plan";
import { ROOM_RUN_CONTROLS_REVIEWED } from "../../mcp/policy";
import { reportedGoalMet } from "./goal-tool";
import { syncScheduledRun } from "./schedule-sync";

/**
 * A room run's steps (003 contracts/run-workflow.md, T011). Plain functions; the durable
 * `"use step"` wrappers in workflow-steps.ts import them, so the workflow's sandbox never
 * bundles the database. Each takes ids only and is safe to replay (RN4): a round, a turn
 * and its accounting happen once.
 */

/** A turn gets as long as a chat reply in the browser would (and no longer). */
const TURN_TIMEOUT_MS = 5 * 60_000;

/** The reasons a run ends with an outcome draft (FR-014): a finished run, not a stop. */
const DRAFTS: RunEndReason[] = [
  "goal_met",
  "round_limit",
  "time_limit",
  "token_limit",
];

async function engineRun(runId: string) {
  const db = await getDb();
  const row = await repo.getRoomRunForEngine(db, runId);
  if (!row) throw new Error("room run not found");
  return { db, ownerId: row.run.ownerId, row };
}

const ended = (row: { roomRun: { endedAt: Date | null } }) =>
  row.roomRun.endedAt !== null;

/** queued → running, once. A replay (or a duplicate start) is told to skip. */
export async function beginRoomRun(
  runId: string,
): Promise<{ skip: true } | { roomId: string }> {
  const { db, ownerId, row } = await engineRun(runId);
  if (ended(row)) return { skip: true };
  if (!(await repo.setRoomRunStatus(db, ownerId, runId, ["queued"], "running")))
    return { skip: true };
  return { roomId: row.roomRun.roomId };
}

/** What `nextStep` decides from: the run's counters, its members and its flags. */
export async function loadRunState(runId: string): Promise<{
  ended: boolean;
  state: RunState;
}> {
  const { db, ownerId, row } = await engineRun(runId);
  const members =
    (await listMembers(db, ownerId, [row.roomRun.roomId])).get(
      row.roomRun.roomId,
    ) ?? [];
  const last =
    row.roomRun.roundsDone > 0
      ? await repo.getRunRound(db, ownerId, runId, row.roomRun.roundsDone)
      : null;
  return {
    ended: ended(row),
    state: {
      limits: row.roomRun.limits,
      roundsDone: row.roomRun.roundsDone,
      tokensUsed: row.roomRun.tokensUsed,
      activeMs: row.roomRun.activeMs,
      memberCount: members.length,
      stopRequested: row.run.stopRequested,
      roomsOn: await roomsEnabled(db, ownerId),
      ...(last
        ? await (async () => {
            const o = await roundOutcome(db, ownerId, last);
            return { goalMet: o.goalMet, lastRoundAllFailed: o.allFailed };
          })()
        : { goalMet: false, lastRoundAllFailed: false }),
    },
  };
}

/**
 * Starts round `position` of the run, or returns it if it already started. Round 1 posts
 * the goal as the owner's message and is an independent round; later rounds are discuss
 * rounds in member order (research R3).
 */
export async function beginRunRound(
  runId: string,
  position: number,
): Promise<{
  roundId: string;
  style: "independent" | "in_turn";
  slots: Slot[];
}> {
  const { db, ownerId, row } = await engineRun(runId);
  const existing = await repo.getRunRound(db, ownerId, runId, position);
  if (existing)
    return {
      roundId: existing.id,
      style: existing.style,
      slots: existing.speakers,
    };
  const room = await getRoomRow(db, ownerId, row.roomRun.roomId);
  const members =
    (await listMembers(db, ownerId, [row.roomRun.roomId])).get(
      row.roomRun.roomId,
    ) ?? [];
  const plan = roundPlan({
    position,
    members: members.map((m) => m.personaId),
    facilitatorId: room?.facilitatorPersonaId ?? null,
  });
  const started = await startRound(
    db,
    ownerId,
    {
      roomId: row.roomRun.roomId,
      kind: plan.kind,
      ...(plan.kind === "message"
        ? { message: { id: `${runId}:goal`, text: row.roomRun.goal } }
        : {}),
    },
    { runId, position, style: plan.style },
  );
  if (!started.ok) {
    // A concurrent replay may have started it.
    const again = await repo.getRunRound(db, ownerId, runId, position);
    if (again)
      return { roundId: again.id, style: again.style, slots: again.speakers };
    throw new Error(`the round couldn't start: ${started.error.message}`);
  }
  return {
    roundId: started.data.roundId,
    style: started.data.style,
    slots: started.data.speakers,
  };
}

type TurnStatus = "done" | "failed" | "skipped" | "awaiting_approval";

type MessageRow = Awaited<ReturnType<typeof listMessages>>[number];

/** The approval ids of a reply's cards still waiting for the owner. */
export const pendingApprovalIds = (row: MessageRow | undefined): string[] =>
  (
    (row?.parts ?? []) as {
      type?: string;
      state?: string;
      approval?: { id: string };
    }[]
  ).flatMap((p) =>
    p.type === "dynamic-tool" && p.state === "approval-requested" && p.approval
      ? [p.approval.id]
      : [],
  );

const statusOf = (row: MessageRow | undefined): TurnStatus =>
  !row
    ? "failed"
    : pendingApprovalIds(row).length
      ? "awaiting_approval"
      : row.metadata?.status === "failed"
        ? "failed"
        : "done";

type TurnResult = { status: TurnStatus; approvalIds?: string[] };

const resultOf = (row: MessageRow | undefined): TurnResult => {
  const status = statusOf(row);
  return status === "awaiting_approval"
    ? { status, approvalIds: pendingApprovalIds(row) }
    : { status };
};

/**
 * One member's turn (research R3): 002's room turn on the server, its stream read to the
 * end. A slot whose reply exists returns that result (a replay runs nothing); a slot
 * claimed by an attempt that never saved a reply counts as failed, never run twice.
 */
export async function memberTurn(
  runId: string,
  roundId: string,
  slot: number,
  /** The owner's decisions on this turn's pending cards (US2): the turn continues. */
  approvals?: { approvalId: string; approved: boolean; grant?: boolean }[],
): Promise<TurnResult> {
  const { db, ownerId, row } = await engineRun(runId);
  const roomId = row.roomRun.roomId;
  const round = await getRoundRow(db, ownerId, roomId, roundId);
  const conversation = await getRoomConversation(db, ownerId, roomId);
  if (!round || !conversation) return { status: "skipped" };
  const own = slotMessages(
    round,
    await listMessages(db, ownerId, conversation.id),
  )[slot];
  if (ended(row) || row.run.stopRequested || round.status !== "running")
    return own ? resultOf(own) : { status: "skipped" };
  // A replay returns the stored result; a turn waiting on cards continues only with the
  // owner's decisions on exactly those cards.
  if (own && !(approvals?.length && pendingApprovalIds(own).length))
    return resultOf(own);
  if (!own && round.claimed.includes(String(slot))) return { status: "failed" };
  const speaker = round.speakers[slot];
  if (!speaker) return { status: "skipped" };
  const result = await runRoomTurn(
    { db, ownerId },
    {
      roomId,
      roundId,
      personaId: speaker.personaId,
      turn: speaker.turn,
      ...(own && approvals?.length ? { approvals } : {}),
    },
    {
      signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
      runTurn: true,
      goalTool: ROOM_RUN_CONTROLS_REVIEWED,
    },
  );
  if (!result.ok) return own ? resultOf(own) : { status: "failed" };
  const reader = result.stream.getReader();
  while (!(await reader.read()).done);
  await result.done;
  const after = slotMessages(
    round,
    await listMessages(db, ownerId, conversation.id),
  )[slot];
  return resultOf(after);
}

/** A round's usage and whether every turn in it failed. */
async function roundOutcome(
  db: Awaited<ReturnType<typeof getDb>>,
  ownerId: string,
  round: NonNullable<Awaited<ReturnType<typeof repo.getRunRound>>>,
) {
  const conversation = await getRoomConversation(db, ownerId, round.roomId);
  const rows = conversation
    ? await listMessages(db, ownerId, conversation.id)
    : [];
  const slots = slotMessages(round, rows);
  const tokens = slots.reduce(
    (n, m) =>
      n +
      (m?.metadata?.usage?.inputTokens ?? 0) +
      (m?.metadata?.usage?.outputTokens ?? 0),
    0,
  );
  // US3 (RN2): the goal is met only by a stored report_goal_met call in the round's
  // closing (facilitator) slot, the one turn offered the tool; reply text is never read.
  const close = round.speakers.findLastIndex((s) => s.turn === "close");
  const goalMet =
    ROOM_RUN_CONTROLS_REVIEWED &&
    close >= 0 &&
    !!slots[close] &&
    slots[close]!.authorPersonaId === round.speakers[close]!.personaId &&
    reportedGoalMet(slots[close]!.parts);
  return {
    tokens,
    allFailed: slots.length > 0 && slots.every((m) => statusOf(m) !== "done"),
    goalMet,
  };
}

/**
 * Closes the run's round (a turn that never saved a reply would leave it running) and
 * records its usage once: tokens from each reply, and the round's time as active time.
 */
export async function finishRunRound(
  runId: string,
  roundId: string,
  position: number,
): Promise<{ allFailed: boolean }> {
  const { db, ownerId, row } = await engineRun(runId);
  const round = await repo.getRunRound(db, ownerId, runId, position);
  if (!round || round.id !== roundId) return { allFailed: true };
  const finishedAt = round.finishedAt ?? new Date();
  if (round.status === "running") {
    await db
      .update(roomRounds)
      .set({ status: "complete", finishedAt })
      .where(
        and(eq(roomRounds.id, round.id), eq(roomRounds.status, "running")),
      );
    await db
      .update(rooms)
      .set({ activeRoundId: null, lastActivityAt: new Date() })
      .where(
        and(
          eq(rooms.ownerId, ownerId),
          eq(rooms.id, row.roomRun.roomId),
          eq(rooms.activeRoundId, round.id),
        ),
      );
  }
  const outcome = await roundOutcome(db, ownerId, round);
  await repo.accountRunRound(db, ownerId, runId, position, {
    tokens: outcome.tokens,
    activeMs: finishedAt.getTime() - round.createdAt.getTime(),
  });
  return { allFailed: outcome.allFailed };
}

/** Ends the run once with its reason; stops its rounds still going and frees the room. */
export async function endRun(runId: string, reason: RunEndReason) {
  const { db, ownerId } = await engineRun(runId);
  await repo.stopRunRounds(db, ownerId, runId);
  await repo.endRoomRun(db, ownerId, runId, reason);
  await syncScheduledRun(db, ownerId, runId);
}

/**
 * The run's outcome draft (FR-014): 002's draftOutcome by the facilitator, or the first
 * member, with HOLD rules unchanged. Once per run; a stopped, expired or failed run
 * doesn't draft.
 */
export async function draftRunOutcome(
  runId: string,
): Promise<{ outcomeId: string | null }> {
  const { db, ownerId, row } = await engineRun(runId);
  if (row.roomRun.outcomeId) return { outcomeId: row.roomRun.outcomeId };
  if (!row.roomRun.endReason || !DRAFTS.includes(row.roomRun.endReason))
    return { outcomeId: null };
  const roomId = row.roomRun.roomId;
  const room = await getRoomRow(db, ownerId, roomId);
  const members = (await listMembers(db, ownerId, [roomId])).get(roomId) ?? [];
  const drafter =
    room?.facilitatorPersonaId &&
    members.some((m) => m.personaId === room.facilitatorPersonaId)
      ? room.facilitatorPersonaId
      : members[0]?.personaId;
  if (!drafter) return { outcomeId: null };
  const draft = await draftOutcome(
    { db, ownerId },
    { roomId, drafterPersonaId: drafter },
  );
  if (!draft.ok) {
    await repo.setRoomRunDraftFailed(db, ownerId, runId);
    return { outcomeId: null };
  }
  await repo.setRoomRunOutcome(db, ownerId, runId, draft.data.outcomeId);
  const now = await repo.getRoomRun(db, ownerId, runId);
  return { outcomeId: now?.roomRun.outcomeId ?? draft.data.outcomeId };
}

/**
 * US3 (research R5): while the owner is typing in the room, no new turn starts. Returns
 * when to look again, or null to go on. Off (always null) until the Q14 review.
 */
export async function waitWhileTyping(
  runId: string,
): Promise<{ until: string | null }> {
  if (!ROOM_RUN_CONTROLS_REVIEWED) return { until: null };
  const { row } = await engineRun(runId);
  const until = row.roomRun.typingUntil;
  if (ended(row) || row.run.stopRequested || !until || until <= new Date())
    return { until: null };
  return { until: until.toISOString() };
}

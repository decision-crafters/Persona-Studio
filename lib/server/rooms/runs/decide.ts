import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import { roomRuns, rooms, runs } from "../../db/schema";
import { fail, ok, type ActionResult } from "../../actions/result";
import { listMessages } from "../../repos/conversations";
import { getRoomConversation, getRoundRow } from "../../repos/rooms";
import * as repo from "../../repos/room-runs";
import { logError } from "../../log";
import { roomsEnabled } from "../service";
import { slotMessages } from "../rounds";
import { parsePauseToken } from "./approvals";
import { pendingApprovalIds } from "./steps";
import type { ApprovalPayload } from "./workflow";

/**
 * The owner's decision on a paused room run (003 US2, research R4; review record
 * reviews/run-approvals.md). The server checks everything before it wakes the run: the
 * run is the owner's and waiting, and the decisions answer exactly the cards waiting in
 * that turn. Then one conditional update (waiting → running) claims the decision, so a
 * second, late or racing decision is refused. The wake-up token routes; it never
 * authorizes. The cards are recorded when the turn continues (002's recordApprovals).
 */
const decideSchema = z.object({
  runId: z.string().min(1),
  approvals: z
    .array(
      z
        .object({
          approvalId: z.string().min(1).max(200),
          approved: z.boolean(),
          /** 027: allow this read tool for the rest of the run; only with an approval. */
          grant: z.boolean().optional(),
        })
        .refine((a) => !(a.grant && !a.approved), {
          message: "A grant needs an approval",
        }),
    )
    .min(1)
    .max(10),
});

const NOT_WAITING = "This run isn't waiting for a decision";

export type DecideDeps = {
  /** Wakes the paused workflow; tests replace it. */
  resume?: (token: string, payload: ApprovalPayload) => Promise<unknown>;
};

async function resumeRun(token: string, payload: ApprovalPayload) {
  const { resumeHook } = await import("workflow/api");
  return resumeHook(token, payload);
}

type PendingCard = {
  approvalId: string;
  toolName: string;
  input: unknown;
};

/** The cards waiting in a paused run's turn, and who's asking. */
async function pausedTurn(
  db: Db,
  ownerId: string,
  row: NonNullable<Awaited<ReturnType<typeof repo.getRoomRun>>>,
) {
  const pause = parsePauseToken(row.roomRun.pendingToolCallId);
  if (!pause || pause.runId !== row.run.id) return null;
  const round = await getRoundRow(
    db,
    ownerId,
    row.roomRun.roomId,
    pause.roundId,
  );
  const conversation = await getRoomConversation(
    db,
    ownerId,
    row.roomRun.roomId,
  );
  if (!round || !conversation) return null;
  const own = slotMessages(
    round,
    await listMessages(db, ownerId, conversation.id),
  )[pause.slot];
  if (!own) return null;
  const ids = new Set(pendingApprovalIds(own));
  const cards: PendingCard[] = (
    own.parts as {
      type?: string;
      toolName?: string;
      input?: unknown;
      approval?: { id: string };
    }[]
  ).flatMap((p) =>
    p.type === "dynamic-tool" && p.approval && ids.has(p.approval.id)
      ? [
          {
            approvalId: p.approval.id,
            toolName: p.toolName ?? "a tool",
            input: p.input ?? null,
          },
        ]
      : [],
  );
  return {
    token: row.roomRun.pendingToolCallId!,
    personaId: own.authorPersonaId ?? round.speakers[pause.slot]?.personaId,
    cards,
  };
}

export async function decideRunApproval(
  db: Db,
  ownerId: string,
  raw: unknown,
  deps: DecideDeps = {},
): Promise<ActionResult<{ runId: string }>> {
  const p = decideSchema.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Choose approve or decline");
  if (!(await roomsEnabled(db, ownerId)))
    return fail("not_found", "Run not found");
  const { runId, approvals } = p.data;
  const row = await repo.getRoomRun(db, ownerId, runId);
  if (!row) return fail("not_found", "Run not found");
  if (row.roomRun.endedAt || row.run.status !== "awaiting_approval")
    return fail("conflict", NOT_WAITING, { reason: "not_waiting" });
  const turn = await pausedTurn(db, ownerId, row);
  if (!turn || !turn.cards.length)
    return fail("conflict", NOT_WAITING, { reason: "not_waiting" });
  const answered = new Set(approvals.map((a) => a.approvalId));
  if (
    answered.size !== approvals.length ||
    answered.size !== turn.cards.length ||
    turn.cards.some((c) => !answered.has(c.approvalId))
  )
    return fail("invalid_input", "Answer every card waiting in this turn");
  // The claim: only one decision moves the run from waiting to running.
  if (
    !(await repo.setRoomRunStatus(
      db,
      ownerId,
      runId,
      ["awaiting_approval"],
      "running",
    ))
  )
    return fail("conflict", NOT_WAITING, { reason: "not_waiting" });
  try {
    await (deps.resume ?? resumeRun)(turn.token, { approvals });
  } catch (e) {
    logError("rooms.run.decide", e, { runId });
    await repo.setRoomRunStatus(
      db,
      ownerId,
      runId,
      ["running"],
      "awaiting_approval",
    );
    return fail("internal", "The run couldn't continue. Try again.");
  }
  return ok({ runId });
}

export type AwaitingRoomRunDTO = {
  runId: string;
  roomId: string;
  roomName: string;
  goal: string;
  personaId: string | null;
  approvalDeadline: string | null;
  cards: PendingCard[];
};

/** Room runs waiting for the owner, soonest deadline first (the Runs inbox). */
export async function listAwaitingRoomRuns(
  db: Db,
  ownerId: string,
): Promise<ActionResult<AwaitingRoomRunDTO[]>> {
  if (!(await roomsEnabled(db, ownerId))) return ok([]);
  const rows = await db
    .select({ run: runs, roomRun: roomRuns, roomName: rooms.name })
    .from(runs)
    .innerJoin(roomRuns, eq(roomRuns.runId, runs.id))
    .innerJoin(rooms, eq(rooms.id, roomRuns.roomId))
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.kind, "room"),
        eq(runs.status, "awaiting_approval"),
        isNull(roomRuns.endedAt),
      ),
    )
    .orderBy(roomRuns.approvalDeadline);
  const out: AwaitingRoomRunDTO[] = [];
  for (const { roomName, ...row } of rows) {
    const turn = await pausedTurn(db, ownerId, row);
    if (!turn?.cards.length) continue;
    out.push({
      runId: row.run.id,
      roomId: row.roomRun.roomId,
      roomName,
      goal: row.roomRun.goal,
      personaId: turn.personaId ?? null,
      approvalDeadline: row.roomRun.approvalDeadline?.toISOString() ?? null,
      cards: turn.cards,
    });
  }
  return ok(out);
}

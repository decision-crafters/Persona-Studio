"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as runsService from "../rooms/runs/service";
import * as decideService from "../rooms/runs/decide";
import * as typingService from "../rooms/runs/typing";

/**
 * Room run Server Actions (003 contracts/server-actions.md). Each re-checks the owner;
 * the services validate their input. There is no stream route: the run panel polls
 * `getRoomRun` (research R9 as amended in PR2, like 007's R5).
 */
export async function startRoomRun(input: {
  roomId: string;
  goal: string;
  limits?: { rounds?: number; minutes?: number; tokens?: number };
}) {
  return withOwner(async (o) =>
    runsService.startRun(await getDb(), o.ownerId, input),
  );
}

export async function stopRoomRun(input: { runId: string }) {
  return withOwner(async (o) =>
    runsService.stopRun(await getDb(), o.ownerId, input),
  );
}

export async function listRoomRuns(input: { roomId: string; before?: string }) {
  return withOwner(async (o) =>
    runsService.listRuns(await getDb(), o.ownerId, input),
  );
}

export async function getRoomRun(input: { runId: string }) {
  return withOwner(async (o) =>
    runsService.getRun(await getDb(), o.ownerId, input),
  );
}

/** 003 US2: the owner's decision on a paused run's cards (from the room or the inbox). */
export async function decideRoomRunApproval(input: {
  runId: string;
  approvals: { approvalId: string; approved: boolean; grant?: boolean }[];
}) {
  return withOwner(async (o) =>
    decideService.decideRunApproval(await getDb(), o.ownerId, input),
  );
}

export async function listAwaitingRoomRuns() {
  return withOwner(async (o) =>
    decideService.listAwaitingRoomRuns(await getDb(), o.ownerId),
  );
}

/** 003 US3: the owner is typing in a room whose run is going (debounced by the client). */
export async function roomRunTyping(input: { roomId: string; runId: string }) {
  return withOwner(async (o) =>
    typingService.pingTyping(await getDb(), o.ownerId, input),
  );
}

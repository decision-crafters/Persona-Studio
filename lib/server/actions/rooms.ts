"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as core from "../rooms/service";
import * as outcomes from "../rooms/outcomes";
import * as preapproval from "../rooms/preapproval";

/**
 * Room Server Actions (002 contracts/server-actions.md). Each re-checks the owner;
 * inputs are validated in `rooms/service.ts`.
 */
export async function listRooms() {
  return withOwner(async (o) => core.listRooms(await getDb(), o.ownerId, {}));
}
export async function getRoom(input: { roomId: string }) {
  return withOwner(async (o) => core.getRoom(await getDb(), o.ownerId, input));
}
export async function createRoom(input: {
  name: string;
  personaIds: string[];
}) {
  return withOwner(async (o) =>
    core.createRoom(await getDb(), o.ownerId, input),
  );
}
export async function setRoundStyle(input: {
  roomId: string;
  style: "independent" | "in_turn";
}) {
  return withOwner(async (o) =>
    core.setRoundStyle(await getDb(), o.ownerId, input),
  );
}
export async function setRoomUptake(input: { roomId: string; on: boolean }) {
  return withOwner(async (o) =>
    core.setRoomUptake(await getDb(), o.ownerId, input),
  );
}
export async function setFacilitator(input: {
  roomId: string;
  personaId: string | null;
}) {
  return withOwner(async (o) =>
    core.setFacilitator(await getDb(), o.ownerId, input),
  );
}
/** 002 FR-017–FR-019: accept a draft (optionally edited) as the next revision. */
export async function acceptOutcome(input: {
  outcomeId: string;
  summary?: string;
  resolutionNote?: string;
}) {
  return withOwner(async (o) =>
    outcomes.acceptOutcome(await getDb(), o.ownerId, input),
  );
}
export async function discardOutcome(input: { outcomeId: string }) {
  return withOwner(async (o) =>
    outcomes.discardOutcome(await getDb(), o.ownerId, input),
  );
}
export async function renameRoom(input: { roomId: string; name: string }) {
  return withOwner(async (o) =>
    core.renameRoom(await getDb(), o.ownerId, input),
  );
}
export async function setRoomMembers(input: {
  roomId: string;
  personaIds: string[];
}) {
  return withOwner(async (o) =>
    core.setRoomMembers(await getDb(), o.ownerId, input),
  );
}
export async function deleteRoom(input: { roomId: string; confirm: true }) {
  return withOwner(async (o) =>
    core.deleteRoom(await getDb(), o.ownerId, input),
  );
}
/** 022 US3 (contracts/room-preapproval.md): a room's read tools without a card. */
export async function getRoomReadPreapproval(input: { roomId: string }) {
  return withOwner(async (o) =>
    preapproval.getRoomReadPreapproval(await getDb(), o.ownerId, input),
  );
}
export async function confirmRoomReadPreapproval(input: {
  roomId: string;
  entries: { personaId: string; toolId: string }[];
  listVersion: string;
  confirm: true;
}) {
  return withOwner(async (o) =>
    preapproval.confirmRoomReadPreapproval(await getDb(), o.ownerId, input),
  );
}
export async function setRoomReadPreapproval(input: {
  roomId: string;
  on: false;
}) {
  return withOwner(async (o) =>
    preapproval.setRoomReadPreapproval(await getDb(), o.ownerId, input),
  );
}
export async function removeRoomReadPreapprovalEntry(input: {
  roomId: string;
  personaId: string;
  toolId: string;
}) {
  return withOwner(async (o) =>
    preapproval.removeRoomReadPreapprovalEntry(await getDb(), o.ownerId, input),
  );
}
export async function getRoundReadPreapprovals(input: {
  roomId: string;
  roundId: string;
}) {
  return withOwner(async (o) =>
    preapproval.getRoundReadPreapprovals(await getDb(), o.ownerId, input),
  );
}

import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client";
import { fail, ok, type ActionResult } from "../actions/result";
import {
  isExposed,
  ROOM_ARG_CHARS,
  ROOM_READ_PREAPPROVAL_REVIEWED,
  ROOM_REPLY_CAP,
  ROOM_ROUND_CAP,
  type ToolKind,
} from "../mcp/policy";
import {
  getRoomPreapproval,
  listRoomAutoCalls,
  listRoomToolRows,
  listRoundAutoCalls,
  removeRoomPreapprovalEntry,
  replaceRoomPreapproval,
  RoomPreapprovalRefused,
  turnOffRoomPreapproval,
} from "../repos/room-preapprovals";
import { getRoomRow, getRoundRow } from "../repos/rooms";
import {
  eligibleForRoom,
  entryMatches,
  roomPreapprovalList,
  type ListEntry,
  type RoomToolRow,
} from "./preapproval-rules";
import { roomsEnabled } from "./service";

/**
 * 022 US3 (contracts/room-preapproval.md; FR-001, FR-002, FR-011–FR-014, FR-023): a room's
 * read tools without a card, as the owner sees and controls them. Every action answers
 * `not_found` while Rooms is off or the room isn't the owner's. Turning it on waits for the
 * owner's recorded review (`forbidden` until then, as 012's pre-approval did); turning it
 * off and removing an entry never wait for anything, so the off switch always works.
 */
const NOT_FOUND = "Room not found";
const NOT_AVAILABLE =
  "Running read tools without a card in rooms isn't available until its review passes.";
const CHANGED =
  "A tool changed since you looked. Review the list and confirm it again.";

export type RoomReadPreapprovalEntry = {
  personaId: string;
  personaName: string;
  toolId: string;
  toolName: string;
  serverName: string;
  serverUrl: string;
  state: ListEntry["state"];
};

export type RoomToolPermission = {
  personaId: string;
  personaName: string;
  toolId: string;
  toolName: string;
  serverName: string;
  kind: ToolKind;
  personaSetting: "approval" | "off";
  inThisRoom: "no-card" | "card" | "needs-review" | "off";
  /** The tool's definition changed; it stays visible even when it cannot run. */
  paused: boolean;
};

export type RoomReadPreapprovalView = {
  /** False until the owner's recorded review passes; the section is hidden then. */
  available: boolean;
  on: boolean;
  confirmedAt: string | null;
  /** Today's eligible list differs from the one confirmed. */
  needsReview: boolean;
  /** Today's eligible list. */
  entries: RoomReadPreapprovalEntry[];
  /**
   * Names the list exactly as shown (each tool's definition and server). A confirmation
   * carries it back; if anything changed in between, it is refused (#104 review).
   */
  listVersion: string;
  /** Every member's tools, for "Tool permissions in this room" (read-only). */
  permissions: RoomToolPermission[];
  limits: {
    perRound: number;
    perReply: number;
    argChars: number;
    perRoundChars: number;
  };
};

const LIMITS = {
  perRound: ROOM_ROUND_CAP,
  perReply: ROOM_REPLY_CAP,
  argChars: ROOM_ARG_CHARS,
  perRoundChars: ROOM_ROUND_CAP * ROOM_ARG_CHARS,
};

/** A digest of the eligible list as the server has it; never the fingerprints themselves. */
function versionOf(entries: RoomToolRow[]): string {
  const h = createHash("sha256");
  for (const e of [...entries].sort((a, b) =>
    `${a.personaId}\0${a.toolId}`.localeCompare(`${b.personaId}\0${b.toolId}`),
  ))
    h.update(
      `${e.personaId}\0${e.toolId}\0${e.fingerprint ?? ""}\0${e.serverUrl}\n`,
    );
  return h.digest("hex").slice(0, 32);
}

const roomInput = z.object({ roomId: z.string().min(1).max(100) });

/** The room is the owner's and Rooms is on; anything else is `not_found`. */
async function ownRoom(db: Db, ownerId: string, roomId: string) {
  if (!(await roomsEnabled(db, ownerId))) return false;
  return !!(await getRoomRow(db, ownerId, roomId));
}

export async function getRoomReadPreapproval(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<RoomReadPreapprovalView>> {
  const parsed = roomInput.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a room");
  const { roomId } = parsed.data;
  if (!(await ownRoom(db, ownerId, roomId)))
    return fail("not_found", NOT_FOUND);
  if (!ROOM_READ_PREAPPROVAL_REVIEWED)
    return ok({
      available: false,
      on: false,
      confirmedAt: null,
      needsReview: false,
      entries: [],
      listVersion: "",
      permissions: [],
      limits: LIMITS,
    });
  const rows = await listRoomToolRows(db, ownerId, roomId);
  const stored = await getRoomPreapproval(db, ownerId, roomId);
  const list = roomPreapprovalList(rows, stored.entries, stored.confirmedAt);
  const permissions = rows.map((r): RoomToolPermission => {
    const entry = stored.entries.find(
      (e) => e.personaId === r.personaId && e.toolId === r.toolId,
    );
    const exposed = isExposed({
      kind: r.kind,
      permission: r.permission,
      drifted: r.drifted,
      sourceEnabled: r.sourceEnabled,
    });
    const inThisRoom: RoomToolPermission["inThisRoom"] = !exposed
      ? "off"
      : !eligibleForRoom(r)
        ? "card"
        : !stored.enabled
          ? "card"
          : !entry
            ? stored.confirmedAt
              ? "needs-review"
              : "card"
            : entryMatches(r, entry)
              ? "no-card"
              : "needs-review";
    return {
      personaId: r.personaId,
      personaName: r.personaName,
      toolId: r.toolId,
      toolName: r.toolName,
      serverName: r.serverName,
      kind: r.kind,
      personaSetting: r.permission === "off" ? "off" : "approval",
      inThisRoom,
      paused: r.drifted,
    };
  });
  return ok({
    available: true,
    on: stored.enabled,
    confirmedAt: stored.confirmedAt?.toISOString() ?? null,
    needsReview: list.needsReview,
    entries: list.entries.map((e) => ({
      personaId: e.personaId,
      personaName: e.personaName,
      toolId: e.toolId,
      toolName: e.toolName,
      serverName: e.serverName,
      serverUrl: e.serverUrl,
      state: e.state,
    })),
    listVersion: versionOf(list.entries),
    permissions,
    limits: LIMITS,
  });
}

/**
 * Turns it on with the list the owner confirmed (FR-001, FR-013). The server rebuilds the
 * eligible list; every entry must be on it, and the list must be the one the owner saw
 * (`listVersion`). What is stored comes from the server's own rows, and the repo checks it
 * again under the room's lock.
 */
export async function confirmRoomReadPreapproval(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ on: true; entries: number }>> {
  const parsed = roomInput
    .extend({
      entries: z
        .array(
          z.object({
            personaId: z.string().min(1).max(100),
            toolId: z.string().min(1).max(100),
          }),
        )
        .min(1)
        .max(100),
      listVersion: z.string().min(1).max(64),
      confirm: z.literal(true),
    })
    .safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "Confirm the list of tools to turn it on");
  const { roomId, entries, listVersion } = parsed.data;
  if (!(await ownRoom(db, ownerId, roomId)))
    return fail("not_found", NOT_FOUND);
  if (!ROOM_READ_PREAPPROVAL_REVIEWED) return fail("forbidden", NOT_AVAILABLE);
  const eligible = (await listRoomToolRows(db, ownerId, roomId)).filter(
    eligibleForRoom,
  );
  if (versionOf(eligible) !== listVersion) return fail("conflict", CHANGED);
  const picked: RoomToolRow[] = [];
  for (const e of entries) {
    const row = eligible.find(
      (r) => r.personaId === e.personaId && r.toolId === e.toolId,
    );
    if (!row)
      return fail(
        "invalid_input",
        "Only members' read tools that need approval can be on the list",
      );
    if (!picked.includes(row)) picked.push(row);
  }
  try {
    await replaceRoomPreapproval(
      db,
      ownerId,
      roomId,
      picked.map((r) => ({
        personaId: r.personaId,
        toolId: r.toolId,
        fingerprint: r.fingerprint!,
        serverUrl: r.serverUrl,
      })),
    );
  } catch (e) {
    if (e instanceof RoomPreapprovalRefused) return fail("conflict", CHANGED);
    throw e;
  }
  return ok({ on: true, entries: picked.length });
}

/** Off for the next call, even mid-round; a call already sent isn't recalled (FR-012). */
export async function setRoomReadPreapproval(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ on: false }>> {
  const parsed = roomInput.extend({ on: z.literal(false) }).safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "Turn it on by confirming the list of tools");
  if (!(await ownRoom(db, ownerId, parsed.data.roomId)))
    return fail("not_found", NOT_FOUND);
  await turnOffRoomPreapproval(db, ownerId, parsed.data.roomId);
  return ok({ on: false });
}

export async function removeRoomReadPreapprovalEntry(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ removed: true }>> {
  const parsed = roomInput
    .extend({
      personaId: z.string().min(1).max(100),
      toolId: z.string().min(1).max(100),
    })
    .safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a tool");
  const { roomId, personaId, toolId } = parsed.data;
  if (!(await ownRoom(db, ownerId, roomId)))
    return fail("not_found", NOT_FOUND);
  await removeRoomPreapprovalEntry(db, ownerId, roomId, personaId, toolId);
  return ok({ removed: true });
}

export type RoundReadPreapprovals = {
  count: number;
  perRound: number;
  calls: {
    id: string;
    /** The model's call id, as the reply's parts carry it. */
    toolCallId: string;
    personaName: string;
    toolName: string;
    serverName: string;
    args: unknown;
    status: string;
  }[];
};

/** A round's calls that ran without a card: who, which tool, where, what was sent (FR-011). */
export async function getRoundReadPreapprovals(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<RoundReadPreapprovals>> {
  const parsed = roomInput
    .extend({ roundId: z.string().min(1).max(100) })
    .safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a round");
  const { roomId, roundId } = parsed.data;
  if (!(await ownRoom(db, ownerId, roomId)))
    return fail("not_found", NOT_FOUND);
  if (!(await getRoundRow(db, ownerId, roomId, roundId)))
    return fail("not_found", "Round not found");
  const calls = await listRoundAutoCalls(db, ownerId, roundId);
  const rows = calls.length ? await listRoomToolRows(db, ownerId, roomId) : [];
  return ok({
    count: calls.length,
    perRound: ROOM_ROUND_CAP,
    calls: calls.map((c) => {
      const r = rows.find(
        (x) => x.personaId === c.personaId && x.toolId === c.toolId,
      );
      return {
        id: c.id,
        toolCallId: callIdOf(c.id),
        personaName: r?.personaName ?? "A former member",
        toolName: r?.toolName ?? "A removed tool",
        serverName: r?.serverName ?? "",
        args: c.args,
        status: c.status,
      };
    }),
  });
}

/** A `tool_calls` row id is `conversationId:toolCallId`; the reply's parts carry the latter. */
const callIdOf = (rowId: string) => rowId.slice(rowId.indexOf(":") + 1);

/**
 * For the room page: each round's calls that ran without a card, and the ids of every such
 * call, so a reply marks only calls the server recorded as the room's (`decided_by`, the
 * owner's #104 review), never by the reason text in its parts. Empty while Rooms is off or
 * the room isn't the owner's. Shown even with the gate off, so a record is never hidden.
 */
export async function roomPreapprovedCalls(
  db: Db,
  ownerId: string,
  roomId: string,
): Promise<{
  byRound: Record<string, RoundReadPreapprovals>;
  toolCallIds: string[];
}> {
  if (!(await ownRoom(db, ownerId, roomId)))
    return { byRound: {}, toolCallIds: [] };
  const calls = await listRoomAutoCalls(db, ownerId, roomId);
  if (!calls.length) return { byRound: {}, toolCallIds: [] };
  const rows = await listRoomToolRows(db, ownerId, roomId);
  const byRound: Record<string, RoundReadPreapprovals> = {};
  for (const c of calls) {
    const r = rows.find(
      (x) => x.personaId === c.personaId && x.toolId === c.toolId,
    );
    const round = (byRound[c.roundId] ??= {
      count: 0,
      perRound: ROOM_ROUND_CAP,
      calls: [],
    });
    round.count++;
    round.calls.push({
      id: c.id,
      toolCallId: callIdOf(c.id),
      personaName: r?.personaName ?? "A former member",
      toolName: r?.toolName ?? "A removed tool",
      serverName: r?.serverName ?? "",
      args: c.args,
      status: c.status,
    });
  }
  return { byRound, toolCallIds: calls.map((c) => callIdOf(c.id)) };
}

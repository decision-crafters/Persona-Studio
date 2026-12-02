import { isExposed, type ToolKind, type ToolPermission } from "../mcp/policy";

/**
 * 022: the pure rules of a room's read tools without a card. No database here; the repo and
 * the service feed these from the server's own rows, never from a request.
 */

/** A round as stored when it started (FR-003): kind, style, run and speakers are fixed. */
export type CoverableRound = {
  kind: "message" | "discuss";
  style: "independent" | "in_turn";
  runId: string | null;
  status: "running" | "complete" | "stopped";
  speakers: { personaId: string; turn: "open" | "reply" | "close" }[];
};

/**
 * Whether a turn may use the room's pre-approval (FR-003, FR-015, research R3): an
 * independent message round the owner started, still running, and a turn that can't see
 * another member's reply from this round. When a facilitator opens the round every member
 * sees the opening, so only the opening is covered; a closing sees every reply, so never.
 * Whether a facilitator opens is read from the round's own speakers, not the room now.
 */
export function coveredTurn(
  round: CoverableRound,
  turn: "open" | "reply" | "close",
): boolean {
  if (
    round.kind !== "message" ||
    round.style !== "independent" ||
    round.runId !== null ||
    round.status !== "running"
  )
    return false;
  if (turn === "close") return false;
  if (turn === "open") return true;
  return !round.speakers.some((s) => s.turn === "open");
}

/** One member's tool, from the server's rows. */
export type RoomToolRow = {
  personaId: string;
  personaName: string;
  toolId: string;
  toolName: string;
  serverName: string;
  serverUrl: string;
  kind: ToolKind;
  permission: ToolPermission;
  drifted: boolean;
  sourceEnabled: boolean;
  fingerprint: string | null;
};

/** One entry of the list the owner confirmed. */
export type StoredEntry = {
  personaId: string;
  toolId: string;
  fingerprint: string;
  serverUrl: string;
};

export type ListEntry = RoomToolRow & {
  state: "covered" | "new" | "changed";
};

/** Whether a tool may be on a room's list (FR-002): read, exposed, needs approval. */
export function eligibleForRoom(r: RoomToolRow): boolean {
  return (
    r.kind === "read" &&
    r.permission === "approval" &&
    !!r.fingerprint &&
    isExposed({
      kind: r.kind,
      permission: r.permission,
      drifted: r.drifted,
      sourceEnabled: r.sourceEnabled,
    })
  );
}

/** Whether a stored entry still applies to this tool as it is now (FR-004). */
export function entryMatches(r: RoomToolRow, e: StoredEntry): boolean {
  return (
    e.personaId === r.personaId &&
    e.toolId === r.toolId &&
    e.fingerprint !== "" &&
    e.fingerprint === r.fingerprint &&
    e.serverUrl === r.serverUrl
  );
}

/**
 * The list a room's switch offers, against the one confirmed (FR-001, research R4). A tool
 * no longer eligible just drops out. After a confirmation, anything new or changed makes the
 * room "Needs review" and isn't covered until confirmed again; it never fixes itself.
 */
export function roomPreapprovalList(
  rows: RoomToolRow[],
  stored: StoredEntry[],
  confirmedAt: Date | null,
): { entries: ListEntry[]; needsReview: boolean } {
  const entries = rows.filter(eligibleForRoom).map((r): ListEntry => {
    const e = stored.find(
      (s) => s.personaId === r.personaId && s.toolId === r.toolId,
    );
    return {
      ...r,
      state: !e ? "new" : entryMatches(r, e) ? "covered" : "changed",
    };
  });
  return {
    entries,
    needsReview: !!confirmedAt && entries.some((e) => e.state !== "covered"),
  };
}

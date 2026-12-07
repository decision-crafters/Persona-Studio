/**
 * Settings → Tool approvals: a read-only count of the owner's approval cards, so the owner
 * can see how many cards they answer and how many were repeats. Changes no approval
 * behaviour; it is the evidence for roadmap item 027 ("approve a read tool for the rest of
 * the session").
 *
 * - A **card** is a call with an approval id: waiting (`pending`), declined, or approved
 *   (`approved`, `running`, `completed`, `failed`). A card that expired with its schedule's
 *   deadline is stored as declined (`schedules/expire.ts`), so it counts as declined.
 * - A **repeat read** is an approved card for a read tool that the same persona already had
 *   approved earlier in the same conversation: a card that "approve for the rest of this
 *   conversation" would have saved. Order is by when each card was decided.
 * - A call **without a card** has no approval id: a schedule's (012) or a room's (022)
 *   pre-approval decided it, or a session grant the owner made on a card (027). The card that
 *   made or raised a grant was the owner's, so it still counts as a card.
 *
 * Only names and counts leave here, never a call's arguments or results.
 */
export type ApprovalRow = {
  callId: string;
  conversationId: string;
  conversationTitle: string;
  conversationKind: "direct" | "room";
  /** The persona of a direct conversation; null for a room. */
  conversationPersonaId: string | null;
  roomId: string | null;
  roomName: string | null;
  /** The persona that made the call. */
  personaId: string;
  toolId: string;
  /** Null when the tool has since been removed. */
  toolName: string | null;
  serverName: string | null;
  toolKind: "read" | "write" | "unknown" | null;
  status:
    | "pending"
    | "approved"
    | "declined"
    | "auto"
    | "running"
    | "completed"
    | "failed";
  decidedBy: "owner" | "schedule" | "room" | "session" | null;
  hasCard: boolean;
  decidedAt: Date | null;
};

export type ApprovalCounts = {
  cards: number;
  approved: number;
  declined: number;
  waiting: number;
  repeatReads: number;
  withoutCard: number;
};

export type ConversationApprovals = ApprovalCounts & {
  id: string;
  title: string;
  kind: "direct" | "room";
  href: string;
};

export type ToolApprovals = ApprovalCounts & {
  toolId: string;
  tool: string;
  server: string;
  kind: "read" | "write" | "unknown";
};

export type ApprovalSummaryCounts = {
  totals: ApprovalCounts;
  withoutCardBy: { room: number; schedule: number; session: number };
  byConversation: ConversationApprovals[];
  byTool: ToolApprovals[];
};

export const MAX_CONVERSATIONS = 20;
export const MAX_TOOLS = 10;

const empty = (): ApprovalCounts => ({
  cards: 0,
  approved: 0,
  declined: 0,
  waiting: 0,
  repeatReads: 0,
  withoutCard: 0,
});

type Outcome = "approved" | "declined" | "waiting" | "withoutCard";

function outcomeOf(r: ApprovalRow): Outcome {
  if (!r.hasCard) return "withoutCard";
  if (r.status === "pending") return "waiting";
  if (r.status === "declined") return "declined";
  return "approved";
}

function add(c: ApprovalCounts, outcome: Outcome, repeat: boolean) {
  if (outcome === "withoutCard") {
    c.withoutCard += 1;
    return;
  }
  c.cards += 1;
  c[outcome] += 1;
  if (repeat) c.repeatReads += 1;
}

/** Most cards first, then most calls without a card; ties keep a stable order. */
function busiest<T extends ApprovalCounts>(a: T, b: T) {
  return b.cards - a.cards || b.withoutCard - a.withoutCard;
}

export function summarizeApprovals(
  rows: readonly ApprovalRow[],
): ApprovalSummaryCounts {
  // Decided cards in the order they were decided; undecided ones after, by id.
  const ordered = [...rows].sort((a, b) => {
    const at = a.decidedAt?.getTime() ?? Number.POSITIVE_INFINITY;
    const bt = b.decidedAt?.getTime() ?? Number.POSITIVE_INFINITY;
    return at - bt || a.callId.localeCompare(b.callId);
  });

  const totals = empty();
  const withoutCardBy = { room: 0, schedule: 0, session: 0 };
  const conversations = new Map<string, ConversationApprovals>();
  const tools = new Map<string, ToolApprovals>();
  const approvedReads = new Set<string>();

  for (const r of ordered) {
    const outcome = outcomeOf(r);
    let repeat = false;
    if (outcome === "approved" && r.toolKind === "read") {
      const key = `${r.conversationId}\u0000${r.personaId}\u0000${r.toolId}`;
      repeat = approvedReads.has(key);
      approvedReads.add(key);
    }
    if (
      outcome === "withoutCard" &&
      (r.decidedBy === "room" ||
        r.decidedBy === "schedule" ||
        r.decidedBy === "session")
    )
      withoutCardBy[r.decidedBy] += 1;

    add(totals, outcome, repeat);

    let conv = conversations.get(r.conversationId);
    if (!conv) {
      const room = r.conversationKind === "room";
      conv = {
        ...empty(),
        id: r.conversationId,
        title: (room ? r.roomName : null) ?? r.conversationTitle,
        kind: r.conversationKind,
        href: room
          ? `/rooms/${r.roomId}`
          : `/personas/${r.conversationPersonaId}/chat/${r.conversationId}`,
      };
      conversations.set(r.conversationId, conv);
    }
    add(conv, outcome, repeat);

    let tool = tools.get(r.toolId);
    if (!tool) {
      tool = {
        ...empty(),
        toolId: r.toolId,
        tool: r.toolName ?? "Removed tool",
        server: r.serverName ?? "",
        kind: r.toolKind ?? "unknown",
      };
      tools.set(r.toolId, tool);
    }
    add(tool, outcome, repeat);
  }

  return {
    totals,
    withoutCardBy,
    byConversation: [...conversations.values()]
      .sort(busiest)
      .slice(0, MAX_CONVERSATIONS),
    byTool: [...tools.values()].sort(busiest).slice(0, MAX_TOOLS),
  };
}

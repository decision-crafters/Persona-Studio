import { describe, expect, it } from "vitest";
import {
  summarizeApprovals,
  type ApprovalRow,
} from "@/lib/server/approvals/summary";

/**
 * Settings → Tool approvals: how many cards the owner answered, and how many of them were a
 * read tool the owner had already approved earlier in the same conversation (the cards that
 * roadmap item 027, "approve a read tool for the rest of the session", would remove).
 */
let seq = 0;
function row(over: Partial<ApprovalRow> = {}): ApprovalRow {
  seq += 1;
  return {
    callId: `call-${seq}`,
    conversationId: "conv-1",
    conversationTitle: "Harbor notes",
    conversationKind: "direct",
    conversationPersonaId: "p-1",
    roomId: null,
    roomName: null,
    personaId: "p-1",
    toolId: "t-search",
    toolName: "notion-search",
    serverName: "Notion",
    toolKind: "read",
    status: "completed",
    decidedBy: "owner",
    hasCard: true,
    decidedAt: new Date(Date.UTC(2026, 11, 1, 10, 0, seq)),
    ...over,
  };
}

describe("summarizeApprovals", () => {
  it("counts cards by outcome; an expired card is stored as declined", () => {
    const s = summarizeApprovals([
      row({ status: "completed" }),
      row({ status: "approved" }),
      row({ status: "failed" }),
      row({ status: "declined" }),
      row({ status: "pending", decidedBy: null, decidedAt: null }),
    ]);
    expect(s.totals).toMatchObject({
      cards: 5,
      approved: 3,
      declined: 1,
      waiting: 1,
      withoutCard: 0,
    });
  });

  it("counts a repeat read: the same persona's read tool approved again in one conversation", () => {
    const s = summarizeApprovals([
      row({ status: "completed" }),
      row({ status: "completed" }),
      row({ status: "completed" }),
      // Declined and waiting cards are never repeats.
      row({ status: "declined" }),
      row({ status: "pending", decidedBy: null, decidedAt: null }),
    ]);
    expect(s.totals.repeatReads).toBe(2);
    expect(s.byConversation[0]).toMatchObject({
      id: "conv-1",
      cards: 5,
      repeatReads: 2,
    });
  });

  it("orders repeats by when each card was decided, not by input order", () => {
    const late = row({ decidedAt: new Date(Date.UTC(2026, 11, 2)) });
    const early = row({ decidedAt: new Date(Date.UTC(2026, 11, 1)) });
    const s = summarizeApprovals([late, early]);
    expect(s.totals.repeatReads).toBe(1);
  });

  it("doesn't count a repeat across conversations, personas, tools, or for write tools", () => {
    const s = summarizeApprovals([
      row(),
      row({ conversationId: "conv-2", conversationTitle: "Other" }),
      row({ personaId: "p-2" }),
      row({ toolId: "t-fetch", toolName: "notion-fetch" }),
      row({ toolId: "t-write", toolName: "create-page", toolKind: "write" }),
      row({ toolId: "t-write", toolName: "create-page", toolKind: "write" }),
    ]);
    expect(s.totals.repeatReads).toBe(0);
  });

  it("counts calls a session grant ran apart from cards; the card that made the grant is still a card (027)", () => {
    const s = summarizeApprovals([
      row({ decidedBy: "owner" }),
      row({ hasCard: false, decidedBy: "session", status: "completed" }),
      row({ hasCard: false, decidedBy: "session", status: "approved" }),
    ]);
    expect(s.totals).toMatchObject({ cards: 1, approved: 1, withoutCard: 2 });
    expect(s.withoutCardBy).toEqual({ room: 0, schedule: 0, session: 2 });
    expect(s.totals.repeatReads).toBe(0);
  });

  it("counts calls that ran without a card apart from cards, by who allowed them", () => {
    const s = summarizeApprovals([
      row(),
      row({ hasCard: false, decidedBy: "room", status: "completed" }),
      row({ hasCard: false, decidedBy: "room", status: "approved" }),
      row({ hasCard: false, decidedBy: "schedule", status: "running" }),
    ]);
    expect(s.totals).toMatchObject({ cards: 1, withoutCard: 3 });
    expect(s.withoutCardBy).toEqual({ room: 2, schedule: 1, session: 0 });
    // A call without a card is never a repeat card, and doesn't make the next card one.
    expect(s.totals.repeatReads).toBe(0);
  });

  it("groups by tool, most cards first, naming a removed tool plainly", () => {
    const s = summarizeApprovals([
      row({ toolId: "t-a", toolName: "lookup_note", serverName: "Fake notes" }),
      row(),
      row(),
      row({
        toolId: "gone",
        toolName: null,
        serverName: null,
        toolKind: null,
      }),
    ]);
    expect(s.byTool.map((t) => [t.tool, t.server, t.cards])).toEqual([
      ["notion-search", "Notion", 2],
      ["lookup_note", "Fake notes", 1],
      ["Removed tool", "", 1],
    ]);
    expect(s.byTool[0]).toMatchObject({ kind: "read", repeatReads: 1 });
    expect(s.byTool[2].kind).toBe("unknown");
  });

  it("links a direct conversation to its chat and a room to the room, most cards first", () => {
    const s = summarizeApprovals([
      row(),
      row({
        conversationId: "room-conv",
        conversationTitle: "New conversation",
        conversationKind: "room",
        conversationPersonaId: null,
        roomId: "room-1",
        roomName: "Lookup review",
      }),
      row({
        conversationId: "room-conv",
        conversationKind: "room",
        conversationPersonaId: null,
        roomId: "room-1",
        roomName: "Lookup review",
      }),
    ]);
    expect(
      s.byConversation.map((c) => [c.title, c.kind, c.href, c.cards]),
    ).toEqual([
      ["Lookup review", "room", "/rooms/room-1", 2],
      ["Harbor notes", "direct", "/personas/p-1/chat/conv-1", 1],
    ]);
  });

  it("keeps the lists short: 20 conversations and 10 tools", () => {
    const rows = Array.from({ length: 30 }, (_, i) =>
      row({
        conversationId: `c-${i}`,
        toolId: `t-${i}`,
        toolName: `tool-${i}`,
      }),
    );
    const s = summarizeApprovals(rows);
    expect(s.byConversation).toHaveLength(20);
    expect(s.byTool).toHaveLength(10);
    expect(s.totals.cards).toBe(30);
  });

  it("is empty with no calls", () => {
    expect(summarizeApprovals([])).toEqual({
      totals: {
        cards: 0,
        approved: 0,
        declined: 0,
        waiting: 0,
        repeatReads: 0,
        withoutCard: 0,
      },
      withoutCardBy: { room: 0, schedule: 0, session: 0 },
      byConversation: [],
      byTool: [],
    });
  });
});

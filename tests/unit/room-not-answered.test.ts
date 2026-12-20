import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RoomView } from "@/components/rooms/room-view";
import type { PersonaUIMessage } from "@/lib/chat/types";

/** #77: the room says who didn't answer, after the round and while it goes on. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/components/studio-provider", () => ({
  useStudio: () => ({ data: { personas: {} } }),
}));
vi.mock("@/lib/server/actions/rooms", () => ({}));
vi.mock("@/lib/server/actions/room-runs", () => ({}));
vi.mock("@/components/rooms/outcome-panel", () => ({
  OutcomePanel: () => null,
}));
vi.mock("@/components/rooms/room-settings", () => ({
  RoomSettings: () => null,
}));
vi.mock("@/components/rooms/run-panel", () => ({ RunPanel: () => null }));
vi.mock("@/components/chat/session-grants", () => ({
  SessionGrants: () => null,
}));
vi.mock("@/components/schedules-panel", () => ({ SchedulesPanel: () => null }));
vi.mock("@/components/chat/message-item", () => ({
  MessageItem: () => createElement("p", null, "a reply"),
}));
vi.mock("@/components/persona-context-panel", () => ({
  PersonaContextPanel: () => null,
}));

const unanswered = {
  id: "m1",
  role: "assistant",
  parts: [{ type: "text", text: "" }],
  metadata: {
    grounded: false,
    invalidMarkers: [],
    model: "",
    status: "failed",
    createdAt: "2026-12-01T00:00:00.000Z",
    roomRoundId: "r1",
    roomTurn: "reply",
    notAnswered: true,
  },
} as PersonaUIMessage;

const render = (open: boolean, message: PersonaUIMessage = unanswered) =>
  renderToStaticMarkup(
    createElement(RoomView, {
      room: {
        id: "room",
        name: "Room",
        roundStyle: "independent",
        facilitatorPersonaId: null,
        members: [
          { personaId: "p1", name: "Ana <b>" },
          { personaId: "p2", name: "Bo" },
        ],
        activeRound: open
          ? {
              id: "r1",
              style: "independent",
              kind: "message",
              speakers: [
                { personaId: "p1", turn: "reply" },
                { personaId: "p2", turn: "reply" },
              ],
              uptake: false,
              startedAt: "2026-12-01T00:00:00.000Z",
            }
          : null,
        discussSuggested: false,
        uptake: false,
        uptakeSwitch: null,
        uptakeStates: {},
        history: [message],
        authors: { m1: "p1" },
        outcomes: { revisions: [], draft: null },
        run: null,
        runs: [],
        runRounds: {},
      },
    }),
  );

describe("who didn't answer", () => {
  it("is named in the history once the round has ended, escaped", () => {
    const html = render(false);
    expect(html).toContain(
      "Ana &lt;b&gt; didn’t answer before the round ended.",
    );
    expect(html).not.toContain("a reply");
  });
  it("is named in its place while the round goes on", () => {
    const html = render(true);
    expect(html).toContain("Ana &lt;b&gt; didn’t answer.");
    expect(html).not.toContain("a reply");
  });
  it("any other reply is shown as one", () => {
    const other = {
      ...unanswered,
      metadata: { ...unanswered.metadata!, notAnswered: undefined },
    };
    expect(render(false, other)).toContain("a reply");
    expect(render(false, other)).not.toContain("didn’t answer");
    expect(render(true, other)).toContain("a reply");
  });
});

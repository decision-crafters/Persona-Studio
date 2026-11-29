import { describe, expect, it } from "vitest";
import { buildInstructions } from "@/lib/server/ai/instructions";
import { buildRoomView } from "@/lib/server/rooms/history-view";

/**
 * Bug ungrounded-advice-not-refused (#18): with nothing in its knowledge, a persona gave
 * full advice under the "Not grounded" label. The prompt now says plainly that the whole
 * reply is a short "my sources don't cover it" for questions and for advice,
 * recommendations and opinions too, and the tool fallbacks no longer say "answer from
 * your knowledge" (which a model can read as general knowledge).
 */
const persona = {
  name: "Keeper",
  identity: "an operations consultant",
  backstory: "",
  values: [],
  voiceGuide: "",
  warmth: 50,
  directness: 50,
  boundaries: [],
};
const passage = {
  n: "1",
  chunkId: "c1",
  sourceId: "s1",
  sourceTitle: "Log",
  sourceKind: "text" as const,
  location: "line 1",
  text: "The lamp was relit in 1923.",
} as unknown as Parameters<typeof buildInstructions>[0]["passages"][number];

describe("no-evidence instructions (#18)", () => {
  it("adds a no-evidence section when nothing matched", () => {
    const text = buildInstructions({ persona, passages: [] });
    const section = /<no_evidence>([\s\S]*?)<\/no_evidence>/.exec(text)?.[1];
    expect(section).toBeDefined();
    expect(section).toMatch(/advice, a recommendation or an opinion/);
    expect(section).toMatch(/whole reply is one or two sentences/);
    expect(section).toMatch(/no recommendation/);
    // Preferences still go to the memory rules (R4 live check).
    expect(section).toMatch(/follow the <memory> rules/);
  });

  it("leaves the section out when passages matched", () => {
    const text = buildInstructions({ persona, passages: [passage] });
    expect(text).not.toMatch(/<no_evidence>/);
  });

  it("widens the refusal rule beyond requests for information", () => {
    const text = buildInstructions({ persona, passages: [] });
    expect(text).toMatch(
      /asks for information, advice, a recommendation or an opinion and the passages do not cover it/,
    );
    expect(text).toMatch(/do not give a recommendation or a hedged answer/);
  });

  it("no tool fallback says 'answer from your knowledge'", () => {
    const text = buildInstructions({
      persona,
      passages: [],
      hasTools: true,
      unavailableSources: ["Docs"],
    });
    expect(text).not.toMatch(/answer from your knowledge/i);
    expect(text).toMatch(
      /answer from your passages, or say they don't cover it/,
    );
  });
});

describe("room view: other members' replies are never your evidence (#18)", () => {
  const view = (
    kind: "message" | "discuss",
    turn: "reply" | "open" | "close",
  ) =>
    buildRoomView({
      rows: [
        {
          id: "u1",
          role: "user",
          authorPersonaId: null,
          parts: [{ type: "text", text: "Should the cafe add a machine?" }],
        },
      ],
      speakerId: "a",
      round: { id: "r1", style: "in_turn", kind },
      turn,
      roomName: "Cafe",
      memberIds: ["a", "b"],
      names: new Map([
        ["a", "Ada"],
        ["b", "Bram"],
      ]),
    });
  const textOf = (v: ReturnType<typeof view>) =>
    v.messages
      .flatMap((m) => m.parts)
      .map((p) => (p.type === "text" ? p.text : ""))
      .join("\n");

  it("says so in every room turn, including discuss and facilitator turns", () => {
    for (const v of [
      view("message", "reply"),
      view("discuss", "reply"),
      view("message", "open"),
      view("message", "close"),
    ]) {
      const t = textOf(v);
      expect(t).toMatch(/never your evidence/);
      expect(t).toMatch(
        /say your knowledge doesn't cover it, and give no recommendation or answer of your own/,
      );
    }
  });
});

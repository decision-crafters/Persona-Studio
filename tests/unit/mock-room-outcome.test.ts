import { describe, expect, it } from "vitest";
import { mockReplyFor } from "@/lib/server/ai/mock-model";

/** 002: the mock model's room outcome draft (e2e only) is valid JSON for the room. */
describe("mock room outcome draft", () => {
  const prompt = (owner: string) => [
    { role: "system", content: "ROOM_OUTCOME_DRAFT\nYou are Keeper" },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `<member id="p1">Keeper</member>\n<member id="p2">Gardener</member>\nThe owner's latest message: ${owner}\n<room_reply id="m1" from="Keeper" judged="yes">x</room_reply>`,
        },
      ],
    },
  ];
  it("agrees by default, citing the room's replies", () => {
    expect(JSON.parse(mockReplyFor(prompt("When?")))).toMatchObject({
      agreement: "agree",
      positions: [{ personaId: "p1" }, { personaId: "p2" }],
      citedMessageIds: ["m1"],
    });
  });
  it("disagrees when the owner says contested", () => {
    expect(JSON.parse(mockReplyFor(prompt("A contested point")))).toMatchObject(
      {
        agreement: "disagree",
      },
    );
  });
});

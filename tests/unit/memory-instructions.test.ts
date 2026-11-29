import { describe, expect, it } from "vitest";
import { buildInstructions } from "@/lib/server/ai/instructions";

// R4 live check 2026-11-06 (checklists/r4-live-check.md): with no matching passages,
// gpt-oss:120b answered "I prefer three contrasting options." with the grounding
// refusal and never called propose_memory. The old rule told it to refuse "and stop"
// for anything the passages didn't cover, which also caught statements about the user.
const persona = {
  name: "Keeper",
  identity: "",
  backstory: "",
  values: [],
  voiceGuide: "",
  warmth: 50,
  directness: 50,
  boundaries: [],
};
const PREFERENCE = "I prefer three contrasting options.";

describe("preference statements vs. the grounding refusal", () => {
  const text = buildInstructions({ persona, passages: [] });
  const rules = /<rules>([\s\S]*?)<\/rules>/.exec(text)![1];

  it("limits the refusal to requests (information, advice, a recommendation or an opinion)", () => {
    expect(rules).toMatch(
      /If the user asks for information, advice, a recommendation or an opinion and the passages do not cover it/,
    );
    expect(rules).toMatch(/Do not answer it from general knowledge/);
  });

  it("no longer tells the model to stop after refusing, which blocked the memory tool", () => {
    expect(rules).not.toMatch(/and stop/);
  });

  it("says a preference like the live-check message is not a question and points to the memory rules", () => {
    expect(PREFERENCE).toMatch(/^I prefer /);
    expect(rules).toMatch(/preference[\s\S]*is not a question/);
    expect(rules).toMatch(
      /Do not say your sources do not cover it\. Acknowledge it briefly in character and follow the <memory> rules/,
    );
    expect(text).toMatch(/<memory>[\s\S]*call propose_memory/);
  });

  it("doesn't call the user's message a question when nothing matched", () => {
    expect(text).toMatch(/\(no passages matched this message\)/);
    expect(text).not.toMatch(/no passages matched this question/);
  });
});

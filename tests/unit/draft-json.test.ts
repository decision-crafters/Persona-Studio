import { describe, expect, it } from "vitest";
import { recoverJsonObject } from "@/lib/server/rooms/draft-json";

/** #221: the draft's JSON from a provider that can't enforce a response format. */
describe("recoverJsonObject", () => {
  const obj = { summary: "Agreed.", agreement: "agree" };

  it("reads a reply that is only JSON", () => {
    expect(recoverJsonObject(JSON.stringify(obj))).toEqual(obj);
  });
  it("reads a fenced json block", () => {
    expect(
      recoverJsonObject(
        `Here is the draft:\n\`\`\`json\n${JSON.stringify(obj)}\n\`\`\``,
      ),
    ).toEqual(obj);
  });
  it("reads an object surrounded by prose", () => {
    expect(
      recoverJsonObject(`Draft: ${JSON.stringify(obj)} Hope this helps.`),
    ).toEqual(obj);
  });
  it("returns null when there is no object", () => {
    expect(recoverJsonObject("I can't draft this.")).toBeNull();
    expect(recoverJsonObject("[1, 2]")).toBeNull();
    expect(recoverJsonObject(undefined)).toBeNull();
  });
});

import { describe, expect, test } from "vitest";
import { mockReplyFor } from "@/lib/server/ai/mock-model";

/** The test model quotes passage [1]'s first sentence, without Markdown heading lines. */
const prompt = (passage: string) => [
  {
    role: "system",
    content: `<passages>\n<passage n="1" source="Help">\n${passage}\n</passage>\n</passages>`,
  },
];

describe("mock reply", () => {
  test("quotes the first sentence of passage 1", () => {
    expect(
      mockReplyFor(prompt("The lamp was relit in 1923. Later, more.")),
    ).toBe("From what I know: The lamp was relit in 1923. [1]");
  });

  test("skips Markdown heading lines in the quote", () => {
    expect(
      mockReplyFor(
        prompt("## Sync\n\nNotes sync every 5 minutes. Offline edits wait."),
      ),
    ).toBe("From what I know: Notes sync every 5 minutes. [1]");
  });
});

import { describe, expect, test } from "vitest";
import { mockToolStep } from "@/lib/server/ai/mock-model";

/**
 * 012 T080: the mock model can report a goal met, so the e2e can reach the goal outcome.
 * Only when `record_run_notes` is offered (a scheduled run) and the instructions ask for it.
 */
const user = (text: string) => [
  { role: "user" as const, content: [{ type: "text" as const, text }] },
];
const offered = [{ type: "function", name: "record_run_notes" }];

describe("mock model: goal mode (012 T080)", () => {
  test("reports the goal met when a run is told to", () => {
    expect(
      mockToolStep(
        user("Index a few more notes. Report the goal met."),
        offered,
      ),
    ).toEqual({
      kind: "call",
      toolName: "record_run_notes",
      input: { summary: "Indexed the remaining notes.", goalMet: true },
    });
  });

  test("does nothing without the instruction or outside a scheduled run", () => {
    expect(mockToolStep(user("Index a few more notes."), offered)).toBeNull();
    expect(
      mockToolStep(user("Report the goal met."), [
        { type: "function", name: "propose_memory" },
      ]),
    ).toBeNull();
  });

  test("answers after the notes are recorded", () => {
    const prompt = [
      ...user("Report the goal met."),
      {
        role: "tool" as const,
        content: [
          {
            type: "tool-result" as const,
            toolName: "record_run_notes",
            output: { type: "json", value: { status: "recorded" } },
          },
        ],
      },
    ];
    expect(mockToolStep(prompt as never, offered)).toEqual({
      kind: "reply",
      text: "I've recorded this run's notes. The goal is met.",
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  refusal,
  slotState,
  roundText,
  serverAhead,
  type SlotSummary,
} from "@/lib/chat/room-round-view";
import type { PersonaUIMessage } from "@/lib/chat/types";

/** #77 part 2: what an open room page makes of the server's view of its round. */
const tool = (id: string, state: string) =>
  ({
    type: "dynamic-tool",
    toolName: "t",
    toolCallId: id,
    state,
    input: {},
    approval: { id: `a-${id}` },
  }) as never;
const text = (t: string) => ({ type: "text", text: t }) as never;
const msg = (
  parts: never[],
  status: "complete" | "failed" = "complete",
  id = "m",
) =>
  ({
    id,
    role: "assistant",
    parts,
    metadata: { status },
  }) as unknown as PersonaUIMessage;

describe("serverAhead", () => {
  const asked = msg([tool("1", "approval-requested")]);
  const said = msg([tool("1", "approval-responded")]);
  const ran = msg([tool("1", "output-available"), text("It says.")]);
  it.each([
    ["nothing saved yet", asked, undefined, false],
    ["nothing here, a reply there", undefined, ran, true],
    ["the same", asked, asked, false],
    ["a card decided elsewhere", asked, said, true],
    ["a card run elsewhere", asked, ran, true],
    ["denied elsewhere", asked, msg([tool("1", "output-denied")]), true],
    ["run elsewhere after it was answered here", said, ran, true],
    ["answered here, not sent yet", said, asked, false],
    ["finished here, the page's data is older", ran, said, false],
    ["more text there", msg([text("a")]), msg([text("a"), text("b")]), true],
    ["more text here", msg([text("a"), text("b")]), msg([text("a")]), false],
    [
      "one card decided here, the other there: not over the one here",
      msg([tool("1", "approval-responded"), tool("2", "approval-requested")]),
      msg([tool("1", "approval-requested"), tool("2", "approval-responded")]),
      false,
    ],
    [
      "another call there, an unsent answer here",
      said,
      msg([tool("1", "approval-requested"), tool("2", "approval-requested")]),
      false,
    ],
    [
      "a different reply in the slot",
      msg([text("part")], "complete", "local"),
      msg([text("")], "failed"),
      true,
    ],
  ])("%s", (_n, local, server, want) => {
    expect(serverAhead(local, server)).toBe(want);
  });
});

describe("refusal", () => {
  const body = (code: string, message = "Words") =>
    JSON.stringify({ error: { code, message } });
  it.each([
    ["not this turn yet", body("not_your_turn"), "wait"],
    ["started elsewhere, or cut off", body("turn_already_taken"), "elsewhere"],
    ["the round ended", body("round_not_running"), "elsewhere"],
    ["anything else", body("rate_limited"), "failed"],
  ])("%s", (_n, raw, kind) => {
    expect(refusal(raw)).toEqual({ kind, message: "Words" });
  });
  it("shows no JSON, and plain words as they are", () => {
    expect(refusal("network error")).toEqual({
      kind: "failed",
      message: "network error",
    });
    expect(refusal("{}")).toEqual({
      kind: "failed",
      message: "The reply couldn’t be made.",
    });
    expect(refusal('{"error":{"code":7,"message":{}}}').message).toBe(
      "The reply couldn’t be made.",
    );
    expect(refusal("<html>502</html>").message).toBe(
      "The reply couldn’t be made.",
    );
  });
});

describe("slotState", () => {
  const wait = { kind: "wait", message: "m" } as const;
  const taken = { kind: "elsewhere", message: "m" } as const;
  const bad = { kind: "failed", message: "m" } as const;
  const asked = msg([tool("1", "approval-requested")]);
  it.each([
    ["streaming", { busy: true, refused: null, reply: asked }, "running"],
    [
      "not started",
      { busy: false, refused: null, reply: undefined },
      "waiting",
    ],
    [
      "another speaker first",
      { busy: false, refused: wait, reply: undefined },
      "waiting",
    ],
    [
      "taken elsewhere",
      { busy: false, refused: taken, reply: undefined },
      "elsewhere",
    ],
    [
      "refused with a reply shown",
      { busy: false, refused: wait, reply: asked },
      "failed",
    ],
    ["failed", { busy: false, refused: bad, reply: undefined }, "failed"],
    [
      "saved as failed",
      { busy: false, refused: null, reply: msg([], "failed") },
      "failed",
    ],
    ["a card", { busy: false, refused: null, reply: asked }, "approval"],
    [
      "one card answered, one not",
      {
        busy: false,
        refused: null,
        reply: msg([
          tool("1", "approval-responded"),
          tool("2", "approval-requested"),
        ]),
      },
      "approval",
    ],
    [
      "answered, not sent yet: not finished",
      {
        busy: false,
        refused: null,
        reply: msg([tool("1", "approval-responded")]),
      },
      "running",
    ],
    [
      "done",
      {
        busy: false,
        refused: null,
        reply: msg([tool("1", "output-available"), text("x")]),
      },
      "finished",
    ],
  ] as const)("%s", (_n, input, want) => {
    expect(slotState(input as never)).toBe(want);
  });
});

describe("roundText", () => {
  const s = (name: string, state: SlotSummary["state"]) => ({ name, state });
  const at = (ms: number, slots: SlotSummary[]) =>
    roundText({ elapsedMs: ms, slots });
  it("the clock, in words that don't change every second", () => {
    expect(at(0, []).clock).toBe("Round running for less than a minute.");
    expect(at(59_999, []).clock).toBe("Round running for less than a minute.");
    expect(at(60_000, []).clock).toBe("Round running for 1 minute.");
    expect(at(150_000, []).clock).toBe("Round running for 2 minutes.");
    expect(at(-5000, []).clock).toBe("Round running for less than a minute.");
    expect(at(3 * 3_600_000 + 60_000, []).clock).toBe(
      "Round running for 3 hours.",
    );
  });
  it("whose card it waits for comes first", () => {
    expect(
      at(0, [s("Ana", "approval"), s("Bo", "running"), s("Cy", "waiting")])
        .waiting,
    ).toBe("Waiting for your decision on Ana’s card.");
    expect(at(0, [s("Ana", "approval"), s("Bo", "approval")]).waiting).toBe(
      "Waiting for your decision on the cards of Ana and Bo.",
    );
    expect(
      at(0, [s("A", "approval"), s("B", "approval"), s("C", "approval")])
        .waiting,
    ).toBe("Waiting for your decision on the cards of A, B and C.");
  });
  it("then who is answering, or answering elsewhere", () => {
    expect(at(0, [s("Ana", "running"), s("Bo", "waiting")]).waiting).toBe(
      "Ana is answering.",
    );
    expect(at(0, [s("Ana", "running"), s("Bo", "running")]).waiting).toBe(
      "Ana and Bo are answering.",
    );
    expect(at(0, [s("Ana", "elsewhere")]).waiting).toBe(
      "Ana is answering in another page, or was cut off. If nothing comes, the round goes on without it after about 6 minutes.",
    );
    expect(at(0, [s("Ana", "finished"), s("Bo", "failed")]).waiting).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import { earlierResults, nextLabel } from "@/lib/server/chat/earlier-results";

/** 001 FR-024: a reply resumed after an approval can still cite what it looked up before. */
const ctx = {
  messageId: "m",
  personaId: "p",
  rowId: (call: string) => `c:${call}`,
};
const part = (id: string) => ({ type: "dynamic-tool", toolCallId: id });
const row = (id: string, o: object = {}, result: object | null = {}) => ({
  id: `c:${id}`,
  messageId: "m",
  personaId: "p",
  status: "completed",
  result: result && {
    citation: "T1",
    tool: "lookup",
    source: "Notes",
    content: `text ${id}`,
    ...result,
  },
  ...o,
});
const run = (parts: object[], rows: object[]) => {
  const r = earlierResults(parts as never, rows as never, ctx);
  return { labels: Object.fromEntries(r.labels), executed: r.executed };
};

describe("earlierResults", () => {
  it("brings back a completed call with the label the model saw", () => {
    expect(run([part("a")], [row("a", {}, { citation: "T1" })])).toEqual({
      labels: { a: "T1" },
      executed: [
        {
          label: "T1",
          toolCallId: "c:a",
          sourceTitle: "lookup · Notes",
          text: "text a",
        },
      ],
    });
  });
  it.each(["pending", "approved", "running", "declined", "failed"])(
    "a %s call isn't citable",
    (status) => {
      const r = run(
        [part("a")],
        [
          row("a", {
            status,
            ...(status === "failed" ? { result: null } : {}),
          }),
        ],
      );
      expect(r.executed).toEqual([]);
      expect(r.labels).toEqual({ a: "T1" });
    },
  );
  it.each<[string, object]>([
    ["another message's", { messageId: "other" }],
    ["another persona's", { personaId: "other" }],
    ["another conversation's", { id: "d:a" }],
  ])("%s result isn't citable", (_n, o) => {
    expect(run([part("a")], [row("a", o)]).executed).toEqual([]);
  });
  it("a row whose call isn't in this reply isn't citable", () => {
    expect(run([part("a")], [row("b")]).executed).toEqual([]);
  });
  it("keeps the stored label, whatever the call's place in the reply", () => {
    // `b` ran first (T1); `a` still waits. Counting places would call both T1.
    const r = run(
      [part("a"), part("b")],
      [
        row("b", {}, { citation: "T1" }),
        row("a", { status: "pending", result: null }),
      ],
    );
    expect(r.labels).toEqual({ b: "T1", a: "T2" });
    expect(r.executed.map((x) => [x.toolCallId, x.label])).toEqual([
      ["c:b", "T1"],
    ]);
  });
  it("a declined call first: the one that ran keeps its own label", () => {
    const r = run(
      [part("a"), part("b")],
      [
        row("a", { status: "declined", result: null }),
        row("b", {}, { citation: "T2" }),
      ],
    );
    expect(r.labels).toEqual({ b: "T2", a: "T1" });
  });
  it("two results that claim one label: the first keeps it, the second isn't citable", () => {
    const r = run(
      [part("a"), part("b")],
      [row("a", {}, { citation: "T1" }), row("b", {}, { citation: "T1" })],
    );
    expect(r.executed.map((x) => x.toolCallId)).toEqual(["c:a"]);
    expect(new Set(Object.values(r.labels)).size).toBe(2);
  });
  it.each([undefined, "", "1", "T0", "T1x", "T1000", "[T1]", 1, "T1\n"])(
    "a stored label that isn't one isn't used: %j",
    (citation) => {
      const r = run([part("a")], [row("a", {}, { citation })]);
      expect(r.executed).toEqual([]);
      expect(r.labels).toEqual({ a: "T1" });
    },
  );
  it.each([null, {}, { content: 5 }, { content: "" }])(
    "a result without text isn't citable: %j",
    (o) => {
      const r = run(
        [part("a")],
        [
          o
            ? {
                ...row("a"),
                result: { citation: "T1", tool: "t", source: "s", ...o },
              }
            : row("a", {}, null),
        ],
      );
      expect(r.executed).toEqual([]);
    },
  );
  it("a part of another kind with a call's id isn't a call", () => {
    const other = { type: "data-note", toolCallId: "a" };
    expect(run([other], [row("a")])).toEqual({ labels: {}, executed: [] });
  });
  it("ignores parts that aren't tool calls", () => {
    expect(
      run([{ type: "text", text: "x" }, { type: "step-start" }], [row("a")]),
    ).toEqual({ labels: {}, executed: [] });
  });
});

describe("nextLabel", () => {
  it.each<[string[], string]>([
    [[], "T1"],
    [["T1"], "T2"],
    [["T1", "T3"], "T2"],
    [["T2"], "T1"],
    [["T1", "T2", "T3"], "T4"],
  ])("%j → %s", (used, want) => {
    expect(nextLabel(used)).toBe(want);
  });
});

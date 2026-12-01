import { describe, expect, it } from "vitest";
import { stripMarkers } from "@/lib/chat/markers";
import { splitHeaders, withoutStrayHeaders } from "@/lib/chat/uptake-header";
import { extractMarkers } from "@/lib/server/ai/citations";
import {
  turnId,
  validateCorrections,
  validateUptake,
  counts,
  type VisibleTurn,
} from "@/lib/server/rooms/uptake";

/**
 * 021 T003 (contracts/uptake.md; FR-003, FR-005–FR-007, FR-009, FR-010; UP1, UP2): the
 * header reader. Ordinary prose is never a header and keeps every character and citation.
 */
const ID = "t-4f1a09c2b7d3e816";
const HEAD = `responds_to: ${ID} "start here"\nmove: challenge\nrestatement: Mira wants X.`;

describe("splitHeaders: prose is left alone", () => {
  it.each([
    ["Correction opening", "Correction: the bridge opened in 1912 [1]."],
    ["Correction later", "Yes [1].\nCorrection: it was 1912 [2]."],
    ["Restatement opening", "Restatement: the source says 1912 [1]."],
    ["Move opening", "Move: the scene to chapter 2 [1]."],
    ["responds_to with no id", "responds_to: your question [1]"],
    ["responds_to with no quote", `responds_to: ${ID} [1]`],
    ["a short id", 'correction: t-12 "x" [1]'],
    ["a long id", `responds_to: ${ID}0 "start here"\n[1]`],
    ["bold", "**Correction:** 1912 [1]."],
    ["words after the quote", `correction: ${ID} "I meant Y" and 1912 [1].`],
    ["a preface in the same part", `Sure!\n${HEAD}\nAnswer [1].`],
    ["restatement before responds_to", `restatement: A [1].\n${HEAD}`],
    ["nothing", ""],
    ["plain", "Plain answer [1]."],
  ])("%s", (_n, text) => {
    const r = splitHeaders([text]);
    expect(r.header).toBeNull();
    expect(r.parts).toEqual([text]);
  });
});

describe("splitHeaders: headers", () => {
  it.each([
    ["a blank line", [`${HEAD}\n\nAnswer [1].`], ["Answer [1]."]],
    ["prose straight after", [`${HEAD}\nAnswer [1].`], ["Answer [1]."]],
    ["blank lines first", [`\n\n${HEAD}\n\nAnswer [1].`], ["Answer [1]."]],
    [
      "a second restatement line",
      [`${HEAD}\nmore of it [1]\n\nAnswer [2].`],
      ["more of it [1]\n\nAnswer [2]."],
    ],
    [
      "Move prose after responds_to",
      [`responds_to: ${ID} "s"\nMove: the scene to 2 [1].`],
      ["Move: the scene to 2 [1]."],
    ],
    [
      "CRLF",
      [`${HEAD.replace(/\n/g, "\r\n")}\r\n\r\nAnswer [1].`],
      ["Answer [1]."],
    ],
    [
      "after an empty part",
      ["", `${HEAD}\n\nAnswer [1].`],
      ["", "Answer [1]."],
    ],
    [
      "after a preface part (a tool call between)",
      ["Let me check.", `${HEAD}\n\nAnswer [1].`],
      ["Let me check.", "Answer [1]."],
    ],
    ["then a tool call", [HEAD, "Answer [1]."], ["", "Answer [1]."]],
    ["nothing after it", [HEAD], [""]],
  ])("%s", (_n, parts, kept) => {
    const r = splitHeaders(parts);
    expect(r.header?.respondsTo?.turn).toBe(ID);
    expect(r.parts).toEqual(kept);
  });

  it("reads every field, keys and id in any case", () => {
    const { header } = splitHeaders([
      `RESPONDS_TO: T-4F1A09C2B7D3E816 "she said "go" twice"\nMove: Agree-And-Extend\nRestatement:  Mira wants X. \ncorrection: ${ID} “I meant Y”\n\nBody`,
    ]);
    expect(header).toMatchObject({
      respondsTo: { turn: ID, quote: 'she said "go" twice' },
      move: "agree-and-extend",
      restatement: "Mira wants X.",
      corrections: [{ turn: ID, text: "I meant Y" }],
    });
    expect(header?.raw).toContain("RESPONDS_TO");
  });

  it("a correction may stand alone", () => {
    const r = splitHeaders([`correction: ${ID} "I meant Y"\n\nAnswer [1].`]);
    expect(r.header?.respondsTo).toBeUndefined();
    expect(r.header?.corrections).toHaveLength(1);
    expect(r.parts).toEqual(["Answer [1]."]);
  });

  it("reads only the first header and removes a repeat", () => {
    const r = splitHeaders([HEAD, `${HEAD.replace("X", "Z")}\n\nAnswer [1].`]);
    expect(r.header?.restatement).toBe("Mira wants X.");
    expect(r.repeated).toBe(true);
    expect(r.parts).toEqual(["", "Answer [1]."]);
  });

  it("removes but doesn't read one when a header was already read (a resumed reply)", () => {
    const r = splitHeaders([`${HEAD}\n\nAnswer [1].`], { alreadyRead: true });
    expect(r.header).toBeNull();
    expect(r.repeated).toBe(true);
    expect(r.parts).toEqual(["Answer [1]."]);
  });

  it("an exact-shape line inside a part stays, but not for citations", () => {
    const text = `Yes [1].\nresponds_to: ${ID} "as in [2]"\nNo [3].`;
    expect(splitHeaders([text])).toMatchObject({
      header: null,
      parts: [text],
      stray: true,
    });
    expect(extractMarkers(withoutStrayHeaders(text))).toEqual(["1", "3"]);
    const prose = "Correction: 1912 [2].\nRestatement: x [3].";
    expect(withoutStrayHeaders(prose)).toBe(prose);
  });

  it.each([
    "responds_t",
    "responds_to: t-4f1a",
    `responds_to: ${ID}`,
    `responds_to: ${ID} "start he`,
    `responds_to: ${ID} "start here"\nmo`,
    `responds_to: ${ID} "start here"\nmove: chal`,
    `${HEAD}\ncorrection: t-4f`,
    `${HEAD}\nrestate`,
  ])("a reply cut off in its header saves none of it: %s", (text) => {
    expect(splitHeaders([text], { cutOff: true }).parts).toEqual([""]);
  });

  it.each([
    "Correct",
    "respond",
    "Correction: the bri",
    "move",
    "Restatement: a",
  ])("a reply cut off in prose keeps it: %s", (text) => {
    expect(splitHeaders([text], { cutOff: true }).parts).toEqual([text]);
  });

  it("long hostile input stays quick", () => {
    const t = Date.now();
    splitHeaders([`responds_to: ${ID} "${'a"'.repeat(200_000)}`]);
    splitHeaders([`responds_to: ${ID} "${'" '.repeat(200_000)}x`]);
    splitHeaders([" ".repeat(300_000) + "x"]);
    splitHeaders(["restatement: ".repeat(50_000)]);
    splitHeaders([`correction: ${ID} "a"\n`.repeat(20_000)]);
    stripMarkers("[".repeat(100_000) + "1" + "]1".repeat(100_000));
    expect(Date.now() - t).toBeLessThan(2_000);
  });
});

describe("stripMarkers (D7)", () => {
  it.each([
    "[1]",
    "[T1]",
    "[1, 2]",
    "[1,T2]",
    "[ 1 ]",
    "【1】",
    "【1†L1-L3】",
    "【1,2】",
    "［2］",
    "[1】",
    "[[1]1]",
    "[[[1]1]1]",
    "[1[2]]",
    "【【1】1】",
    "[T[1]1]",
    "[1,[2]3]",
  ])("leaves no citation in %s", (m) => {
    const out = stripMarkers(`The lamp ${m} was lit ${m}.`);
    expect(extractMarkers(out)).toEqual([]);
    expect(out).toContain("The lamp");
    expect(out).toContain("was lit");
  });
  it("leaves other brackets alone", () => {
    for (const t of ["[a]", "[link](x)", "[2024]", "a [ ] b", "x[i]"])
      expect(stripMarkers(t)).toBe(t);
  });
  it("keeps other brackets beside a nested mark", () => {
    expect(stripMarkers("[[1]1] and [link](x)")).toBe(" and [link](x)");
  });
  it("leaves none in deep nesting", () => {
    const deep = "[".repeat(50) + "1" + "]1".repeat(50) + "]";
    expect(extractMarkers(stripMarkers(deep))).toEqual([]);
  });
});

describe("turnId", () => {
  it("is stable, 16 hexadecimal characters, and not the message id", () => {
    expect(turnId("m1")).toMatch(/^t-[0-9a-f]{16}$/);
    expect(turnId("m1")).toBe(turnId("m1"));
    expect(turnId("m1")).not.toBe(turnId("m2"));
  });
});

const turns: VisibleTurn[] = [
  {
    messageId: "a1",
    authorId: "ann",
    prose: "We should start   here [1], at the “crossing”, salt & <pepper>.",
    inSequence: true,
    completed: true,
  },
  {
    messageId: "b1",
    authorId: "ben",
    prose: "I agree to start here.",
    inSequence: true,
    completed: true,
  },
  {
    messageId: "old",
    authorId: "ann",
    prose: "start here",
    inSequence: false,
    completed: true,
  },
  {
    messageId: "half",
    authorId: "ann",
    prose: "start here",
    inSequence: true,
    completed: false,
  },
];
const head = (o: {
  id?: string;
  quote?: string;
  move?: string | null;
  restatement?: string | null;
}) =>
  splitHeaders([
    [
      `responds_to: ${turnId(o.id ?? "a1")} "${o.quote ?? "start here"}"`,
      o.move === null ? "" : `move: ${o.move ?? "challenge"}`,
      o.restatement === null
        ? ""
        : `restatement: ${o.restatement ?? "Ann wants the crossing first."}`,
    ]
      .filter(Boolean)
      .join("\n"),
  ]).header;
const check = (
  header: ReturnType<typeof head>,
  more: Partial<Parameters<typeof validateUptake>[1]> = {},
) =>
  validateUptake(header, {
    due: true,
    speakerId: "ben",
    turns,
    prose: "Is it?",
    hasSupport: true,
    ...more,
  });

describe("validateUptake", () => {
  it("records a valid one", () => {
    expect(check(head({}))).toEqual({
      uptake: {
        turn: turnId("a1"),
        messageId: "a1",
        quote: "start here",
        move: "challenge",
        restatement: "Ann wants the crossing first.",
        supported: true,
      },
      notes: [],
    });
  });
  it.each([
    ["spaces folded", "should start here"],
    ["marks ignored", "start here [1], at"],
    ["no mark", "start here, at the"],
    ["escaped as the member saw it", "salt &amp; &lt;pepper&gt;"],
    ["not escaped", "salt & <pepper>"],
    ["curly quotes folded", 'at the "crossing"'],
  ])("finds the words: %s", (_n, quote) => {
    expect(check(head({ quote })).uptake).not.toBeNull();
  });
  it.each([
    ["missing", null],
    ["incomplete", head({ move: null })],
    ["incomplete", head({ restatement: null })],
    ["unknown-turn", head({ id: "nope" })],
    ["unknown-turn", head({ id: "half" })],
    ["own-turn", head({ id: "b1" })],
    ["not-in-sequence", head({ id: "old" })],
    ["quote-not-found", head({ quote: "Start here" })],
    ["quote-not-found", head({ quote: "never said" })],
    ["quote-not-found", head({ quote: "at" })],
    ["quote-not-found", head({ quote: "[1]" })],
    ["too-long", head({ quote: "x".repeat(601) })],
    ["too-long", head({ restatement: "x".repeat(801) })],
    ["unknown-move", head({ move: "rebut" })],
    ["restatement-repeats-quote", head({ restatement: "START  here" })],
  ])("notes %s and records none", (note, header) => {
    expect(check(header)).toEqual({ uptake: null, notes: [note] });
  });
  it("takes a quote of 600 and a restatement of 800 (the 2026-12-01 trial)", () => {
    const long = "word ".repeat(120).trim();
    const r = check(head({ quote: long, restatement: "y".repeat(800) }), {
      turns: [{ ...turns[0], prose: `${long} and more` }],
    });
    expect(long.length).toBeGreaterThan(590);
    expect(r.uptake?.restatement).toHaveLength(800);
    const c = splitHeaders([
      `correction: ${turnId("u1")} "${"z".repeat(800)}"`,
    ]);
    expect(
      validateCorrections(c.header, {
        speakerId: "ann",
        shown: ["u1"],
        uptakes: [{ messageId: "u1", targetAuthorId: "ann" }],
        prose: "Body",
      }).corrections,
    ).toHaveLength(1);
  });
  it.each(["", "  \n"])(
    "records none when the reply says nothing: %j",
    (prose) => {
      expect(check(head({}), { prose })).toEqual({ uptake: null, notes: [] });
    },
  );
  it("notes nothing missing when none is due", () => {
    expect(check(null, { due: false })).toEqual({ uptake: null, notes: [] });
    const only = splitHeaders([`correction: ${ID} "Y"`]).header;
    expect(check(only, { due: false }).notes).toEqual([]);
    expect(check(only).notes).toEqual(["missing"]);
  });
  it.each([
    ["clarify", "It is so.", true],
    ["concede", "It is so.", true],
    ["challenge", "Is it so?", true],
    ["challenge", "It isn't so.", false],
    ["agree-and-extend", "Is it so?", false],
    ["answer", "Is it so?", false],
  ])("no support: %s with %j is supported=%s (FR-009)", (move, prose, want) => {
    const r = check(head({ move }), { hasSupport: false, prose });
    expect(r.uptake?.supported).toBe(want);
    expect(r.notes).toEqual(want ? [] : ["unsupported-move"]);
  });
});

describe("validateCorrections", () => {
  const ctx = {
    shown: ["u1", "u2"],
    uptakes: [
      { messageId: "u1", targetAuthorId: "ann" },
      { messageId: "u2", targetAuthorId: "ann" },
      { messageId: "u3", targetAuthorId: "ann" },
      { messageId: "u4", targetAuthorId: "ben" },
    ],
    speakerId: "ann",
    prose: "Body",
  };
  const run = (lines: string[], more = {}) =>
    validateCorrections(splitHeaders([lines.join("\n")]).header, {
      ...ctx,
      ...more,
    });
  const c = (id: string, text = "I meant Y") =>
    `correction: ${turnId(id)} "${text}"`;

  it("accepts ones it was shown", () => {
    expect(run([c("u1"), c("u2", "Z")])).toEqual({
      corrections: [
        { messageId: "u1", text: "I meant Y" },
        { messageId: "u2", text: "Z" },
      ],
      unread: [],
      notes: [],
    });
  });
  it.each([
    ["correction-not-shown", "u3"],
    ["correction-not-yours", "u4"],
    ["correction-unreadable", "nope"],
  ])("%s is ignored, and nothing shown counts as let stand", (note, id) => {
    expect(run([c(id)])).toEqual({
      corrections: [],
      unread: "all",
      notes: [note],
    });
  });
  it("keeps the valid ones beside an unmatched one", () => {
    const r = run([c("u1"), c("u4")]);
    expect(r.corrections).toEqual([{ messageId: "u1", text: "I meant Y" }]);
    expect(r.unread).toBe("all");
  });
  it.each(["x".repeat(801), "  "])("too long or empty is unread", (text) => {
    expect(run([c("u1", text)])).toEqual({
      corrections: [],
      unread: ["u1"],
      notes: ["correction-unreadable"],
    });
  });
  it("a fourth, and a second for the same reply, don't count", () => {
    const shown = ["u1", "u2", "u3"];
    const r = run([c("u1"), c("u1", "no"), c("u2"), c("u3")], { shown });
    expect(r.corrections).toEqual([
      { messageId: "u1", text: "I meant Y" },
      { messageId: "u2", text: "I meant Y" },
    ]);
    expect(r.unread).toEqual(["u3"]);
  });
  it("a prose line starting Correction: keeps shown ones unconfirmed", () => {
    const prose = "Well.\nCorrection: that isn't what I said.";
    expect(validateCorrections(null, { ...ctx, prose })).toEqual({
      corrections: [],
      unread: "all",
      notes: ["correction-unreadable"],
    });
    expect(validateCorrections(null, { ...ctx, prose, shown: [] })).toEqual({
      corrections: [],
      unread: [],
      notes: [],
    });
  });
});

describe("counts: whether a reply says anything (021, after the trial)", () => {
  const text = (t: string) => [{ type: "text", text: t }];
  const card = { type: "dynamic-tool", state: "approval-requested" };
  const ok = { status: "complete" as const };
  it.each<[string, unknown[], Parameters<typeof counts>[1], boolean]>([
    ["text", text("Yes."), ok, true],
    ["no text", text(""), ok, false],
    ["only spaces", text("  \n"), ok, false],
    ["no parts", [], ok, false],
    [
      "a correction and no text",
      text(""),
      { ...ok, corrections: [{ messageId: "m", text: "c" }] },
      true,
    ],
    ["no corrections and no text", text(""), { ...ok, corrections: [] }, false],
    ["failed", text("Yes."), { status: "failed" }, false],
    ["stopped", text("Yes."), { status: "stopped" }, false],
    ["waiting for an approval", [...text("Yes."), card], ok, false],
    ["no metadata", text("Yes."), null, false],
  ])("%s", (_n, parts, meta, want) => {
    expect(counts(parts, meta)).toBe(want);
  });
});

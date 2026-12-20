import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UptakeLabel } from "@/components/rooms/uptake-label";
import { DiscussSuggestion } from "@/components/rooms/discuss-suggestion";
import { hideHeaders, UPTAKE_NOTES } from "@/lib/chat/uptake-header";
import type { PersonaMessageMetadata } from "@/lib/chat/types";

/** 021 T019 (FR-013, FR-018; plan D3): what the owner sees. */
const meta = (o: Partial<PersonaMessageMetadata> = {}) =>
  ({
    grounded: false,
    invalidMarkers: [],
    model: "",
    status: "complete",
    createdAt: "",
    ...o,
  }) as PersonaMessageMetadata;
const uptake = {
  turn: "t-4f1a09c2b7d3e816",
  messageId: "m1",
  quote: "relit in <b>spring</b>",
  move: "challenge" as const,
  restatement: "Keeper says <i>spring</i>.",
  supported: true,
};
const label = (
  m: PersonaMessageMetadata,
  authorOf = (): string | null => "Keeper",
) => renderToStaticMarkup(h(UptakeLabel, { metadata: m, authorOf }));

describe("UptakeLabel", () => {
  it("shows the move, a link to the reply, its words and the restatement, escaped", () => {
    const html = label(meta({ uptake }));
    expect(html).toContain('href="#reply-m1"');
    expect(html).toMatch(/Challenges .*Keeper/);
    expect(html).toContain("relit in &lt;b&gt;spring&lt;/b&gt;");
    expect(html).toContain("Keeper says &lt;i&gt;spring&lt;/i&gt;.");
  });
  it.each([
    ["agree-and-extend", "Agrees with"],
    ["concede", "Concedes to"],
    ["clarify", "Asks to clarify"],
    ["answer", "Answers"],
  ] as const)("%s reads %s", (move, words) => {
    expect(label(meta({ uptake: { ...uptake, move } }))).toContain(words);
  });
  it("says when the reply it took up is gone, without a link", () => {
    const html = label(meta({ uptake }), () => null);
    expect(html).not.toContain("href=");
    expect(html).toContain("a reply no longer here");
  });
  it.each(UPTAKE_NOTES)("%s has words of its own", (note) => {
    const html = label(meta({ uptakeNotes: [note] }));
    expect(html).toMatch(/<p[^>]*>.{12,}<\/p>/);
    expect(html).not.toContain(note);
  });
  it("shows what was written when none was recorded, and nothing when nothing happened", () => {
    const noted = label(
      meta({ uptakeNotes: ["unknown-turn"], uptakeRaw: "responds_to: <x>" }),
    );
    expect(noted).toContain("Notes about this reply");
    expect(noted).toContain("responds_to: &lt;x&gt;");
    expect(label(meta())).toBe("");
  });
});

describe("DiscussSuggestion", () => {
  const html = (show: boolean) =>
    renderToStaticMarkup(h(DiscussSuggestion, { show }));
  it("is a live region that is there before its words, with no button of its own", () => {
    expect(html(false)).toContain('role="status"');
    expect(html(false)).not.toContain("separately");
    expect(html(true)).toContain("answered separately");
    expect(html(true)).toContain("Discuss");
    expect(html(true)).not.toContain("<button");
  });
});

describe("hideHeaders", () => {
  const H =
    'responds_to: t-4f1a09c2b7d3e816 "relit"\nmove: challenge\nrestatement: x';
  const parts = (...t: string[]) =>
    t.map((text) => ({ type: "text" as const, text }));
  it("hides a header, whole or still streaming, and nothing else", () => {
    expect(hideHeaders(parts(`${H}\n\nBody`), true)).toEqual(parts("Body"));
    expect(hideHeaders(parts("responds_to: t-4f1a"), true)).toEqual(parts(""));
    expect(hideHeaders(parts("Correction: 1912 [1]."), true)).toEqual(
      parts("Correction: 1912 [1]."),
    );
    const tool = { type: "tool" as const };
    expect(hideHeaders([...parts(H), tool, ...parts("Body")], false)).toEqual([
      ...parts(""),
      tool,
      ...parts("Body"),
    ]);
  });
});

describe("UptakeLabel states (T024, FR-011, FR-013)", () => {
  const html = (
    state?: {
      state: "unconfirmed" | "uncorrected" | "corrected";
      correction?: string;
    },
    authorOf: () => string | null = () => "Keeper",
  ) =>
    renderToStaticMarkup(
      h(UptakeLabel, { metadata: meta({ uptake }), authorOf, state }),
    );
  it.each([
    [undefined, "Keeper hasn’t confirmed this yet"],
    [{ state: "unconfirmed" as const }, "Keeper hasn’t confirmed this yet"],
    [
      { state: "uncorrected" as const },
      "Keeper was shown this and let it stand",
    ],
    [
      { state: "corrected" as const, correction: "I meant <b>1924</b>." },
      "Keeper corrected this",
    ],
  ])("%j", (state, words) => {
    expect(html(state)).toContain(words);
  });
  it("shows the correction, escaped, and only when corrected", () => {
    expect(
      html({ state: "corrected", correction: "I meant <b>1924</b>." }),
    ).toContain("I meant &lt;b&gt;1924&lt;/b&gt;.");
    expect(html({ state: "uncorrected", correction: "x1924" })).not.toContain(
      "x1924",
    );
  });
  it("says nothing about confirming when the author is gone", () => {
    expect(html({ state: "unconfirmed" }, () => null)).not.toContain(
      "confirmed",
    );
  });
});

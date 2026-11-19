import { describe, expect, it } from "vitest";
import {
  NOTE_MAX,
  QUOTE_MAX,
  checkNote,
  verifyQuote,
} from "@/lib/server/runs/research/quotes";

/**
 * 007 T016 (research R7): a quote counts only if it appears verbatim in the captured page,
 * ignoring differences in whitespace; its offset points into the original snapshot.
 */
const page =
  "Lighthouse log.\n\nThe lamp at Cape Wren was relit on 3 March 1898\nby keeper   Ada Moss. The tower is white.";

describe("research quotes", () => {
  it("accepts a verbatim quote and returns its offset in the snapshot", () => {
    const r = verifyQuote(page, "The lamp at Cape Wren was relit");
    expect(r).toEqual({ ok: true, offset: page.indexOf("The lamp") });
  });

  it("ignores whitespace differences, including line breaks", () => {
    const r = verifyQuote(page, "relit on 3 March 1898 by keeper Ada Moss.");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.offset).toBe(page.indexOf("relit on"));
  });

  it("rejects a quote that isn't in the page, even a near miss", () => {
    expect(verifyQuote(page, "The lamp was relit in 1899")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(verifyQuote(page, "the lamp at cape wren")).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("rejects an empty quote and one over 1,200 characters", () => {
    expect(verifyQuote(page, "   ")).toEqual({ ok: false, reason: "empty" });
    expect(QUOTE_MAX).toBe(1200);
    const long = "x".repeat(1201);
    expect(verifyQuote(long, long)).toEqual({ ok: false, reason: "too_long" });
  });

  it("limits a note to 500 characters", () => {
    expect(NOTE_MAX).toBe(500);
    expect(checkNote("Relit in spring.")).toBe(true);
    expect(checkNote(undefined)).toBe(true);
    expect(checkNote("x".repeat(501))).toBe(false);
  });
});

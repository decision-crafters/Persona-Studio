import { describe, expect, test } from "vitest";
import { argumentsWithinLimit, ROOM_ARG_CHARS } from "@/lib/server/mcp/policy";

/**
 * 022 T004 (FR-007, Q4, research R6): an automatic call's arguments are at most 200
 * characters, the longest text value and all of them together. Longer gets a card, never cut.
 */
const s = (n: number) => "x".repeat(n);

describe("argumentsWithinLimit", () => {
  test("the limit is 200", () => {
    expect(ROOM_ARG_CHARS).toBe(200);
  });

  test("one value of 200 passes, 201 doesn't", () => {
    expect(argumentsWithinLimit({ q: s(199) })).toBe(true);
    expect(argumentsWithinLimit({ q: s(200) })).toBe(false); // the key counts too
    expect(argumentsWithinLimit({ [s(1)]: s(199) })).toBe(true);
    expect(argumentsWithinLimit({ [s(1)]: s(200) })).toBe(false);
  });

  test("all values together count, not just the longest", () => {
    expect(argumentsWithinLimit({ a: s(99), b: s(99) })).toBe(true);
    expect(argumentsWithinLimit({ a: s(99), b: s(100) })).toBe(false);
  });

  test("nested objects and arrays are counted", () => {
    expect(argumentsWithinLimit({ f: { g: [s(100), s(100)] } })).toBe(false);
    expect(argumentsWithinLimit({ f: { g: [s(90), s(90)] } })).toBe(true);
  });

  test("keys count, so a free-form object can't carry text in its keys", () => {
    expect(argumentsWithinLimit({ [s(201)]: true })).toBe(false);
  });

  test("numbers and booleans count by their text; null and absent count nothing", () => {
    expect(argumentsWithinLimit({ n: Number("1".repeat(15)), b: true })).toBe(
      true,
    );
    expect(argumentsWithinLimit({ n: null })).toBe(true);
    expect(argumentsWithinLimit(undefined)).toBe(true);
    expect(argumentsWithinLimit({})).toBe(true);
    const many = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`k${i}`, 123456]),
    );
    expect(argumentsWithinLimit(many)).toBe(false);
  });

  test("a bare string input counts as one value", () => {
    expect(argumentsWithinLimit(s(200))).toBe(true);
    expect(argumentsWithinLimit(s(201))).toBe(false);
  });

  // The owner's #93 review: a deep input must give a card, never throw past the decision.
  test("very deep nesting gets a card and never throws", () => {
    let deep: unknown = [];
    for (let i = 0; i < 200_000; i++) deep = [deep];
    expect(() => argumentsWithinLimit({ q: deep })).not.toThrow();
    expect(argumentsWithinLimit({ q: deep })).toBe(false);
  });

  test("a shallow input with many empty values passes; too many values gets a card", () => {
    expect(argumentsWithinLimit({ a: [[], [], {}] })).toBe(true);
    expect(
      argumentsWithinLimit({ a: Array.from({ length: 5000 }, () => null) }),
    ).toBe(false);
  });
});

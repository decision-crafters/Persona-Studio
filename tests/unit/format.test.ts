import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, plural } from "@/lib/format";

// 015 US5 (T042; research R10): one plural helper and one pair of date formatters.
describe("plural", () => {
  it("is the shared #191 helper", () => {
    expect(plural(1, "source")).toBe("1 source");
    expect(plural(2, "reply", "replies")).toBe("2 replies");
  });
});

const ISO = "2026-11-25T14:05:00.000Z";
const opts = { locale: "en-GB", timeZone: "UTC" } as const;

describe("formatDate", () => {
  it("is a readable date, never raw ISO", () => {
    const text = formatDate(ISO, opts);
    expect(text).toBe("25 Nov 2026");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
  it("follows the time zone", () => {
    expect(
      formatDate("2026-11-25T23:30:00Z", { ...opts, timeZone: "Asia/Tokyo" }),
    ).toBe("26 Nov 2026");
  });
  it("accepts a Date and returns empty text for an invalid or missing value", () => {
    expect(formatDate(new Date(ISO), opts)).toBe("25 Nov 2026");
    expect(formatDate("not a date", opts)).toBe("");
    expect(formatDate(undefined, opts)).toBe("");
    expect(formatDate(null, opts)).toBe("");
  });
});

describe("formatDateTime", () => {
  it("has the weekday, day, month and a short time", () => {
    const text = formatDateTime(ISO, opts);
    expect(text).toMatch(/^Wed,? 25 Nov,? 14:05$/);
    expect(text).not.toContain("T14");
  });
  it("can include the year", () => {
    expect(formatDateTime(ISO, { ...opts, year: true })).toMatch(/2026/);
  });
  it("returns empty text for an invalid value", () => {
    expect(formatDateTime("", opts)).toBe("");
  });
});

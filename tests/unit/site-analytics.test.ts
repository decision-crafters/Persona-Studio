import { describe, expect, it } from "vitest";
import { allowsAnalytics, scrubAnalyticsEvent } from "@/lib/site-analytics";
import { readFileSync } from "node:fs";

/** 019 (FR-007, AC4): analytics reports page addresses, and the reset page's holds a token. */
const SITE = "https://studio.example.com";

describe("site analytics", () => {
  it.each(["/sign-in/reset", "/sign-in/reset/"])("is off on %s", (path) => {
    expect(allowsAnalytics(path)).toBe(false);
  });

  it.each(["/", "/sign-in", "/sign-in/forgot", "/try", null])(
    "stays on for %s",
    (path) => {
      expect(allowsAnalytics(path)).toBe(true);
    },
  );

  it("drops an event from the reset page, however it got there", () => {
    for (const url of [
      `${SITE}/sign-in/reset#token=abc`,
      `${SITE}/sign-in/reset`,
      `${SITE}/sign-in/reset?x=1#token=abc`,
    ])
      expect(scrubAnalyticsEvent({ type: "pageview", url })).toBeNull();
  });

  it("removes a fragment from any other event", () => {
    const e = scrubAnalyticsEvent({
      type: "pageview",
      url: `${SITE}/sign-in#token=abc`,
    });
    expect(e).toEqual({ type: "pageview", url: `${SITE}/sign-in` });
  });

  it("drops an event whose address can't be read", () => {
    expect(scrubAnalyticsEvent({ type: "pageview", url: "::" })).toBeNull();
  });

  it("is the only way analytics is loaded", () => {
    const layout = readFileSync("app/layout.tsx", "utf8");
    expect(layout).not.toContain("@vercel/analytics");
    expect(layout).toContain("<SiteAnalytics />");
    const component = readFileSync("components/site-analytics.tsx", "utf8");
    expect(component).toContain("beforeSend={scrubAnalyticsEvent}");
    expect(component).toContain("allowsAnalytics(");
  });
});

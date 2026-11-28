import { describe, expect, it } from "vitest";
import { config } from "@/proxy";

/**
 * 007 T004: the owner-session redirect covers pages only. The workflow engine's runtime
 * routes (/.well-known/workflow/…) must stay outside it (contracts/http-routes.md).
 */
const matches = (path: string) =>
  config.matcher.some((m) => new RegExp(`^${m}$`).test(path));

describe("proxy matcher", () => {
  it("covers studio pages", () => {
    for (const p of ["/studio", "/rooms", "/personas/abc/edit"])
      expect(matches(p)).toBe(true);
  });

  it("skips APIs, auth pages, assets and the workflow runtime", () => {
    for (const p of [
      "/api/chat",
      "/sign-in",
      "/setup",
      "/favicon.ico",
      "/.well-known/workflow/v1/flow",
      "/.well-known/workflow/v1/step",
      // 016 R9: the public demo sandbox.
      "/try",
    ])
      expect(matches(p)).toBe(false);
  });
});

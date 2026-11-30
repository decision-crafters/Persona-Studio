import { describe, expect, it, vi } from "vitest";
import { takeResetToken } from "@/lib/reset-token-reader";

/** 019 T032 (FR-007, AC4): the token is read from the fragment once and leaves the address bar. */
const TOKEN = "Ab_-".repeat(10) + "xyz";
function browser(hash: string) {
  const location = { hash, pathname: "/sign-in/reset", search: "" };
  const history = {
    state: { keep: true },
    replaceState: vi.fn(() => void (location.hash = "")),
  };
  return { location, history };
}

describe("takeResetToken", () => {
  it("reads the token and replaces the history entry", () => {
    const b = browser(`#token=${TOKEN}`);
    expect(takeResetToken(b.location, b.history)).toBe(TOKEN);
    expect(b.history.replaceState).toHaveBeenCalledWith(
      { keep: true },
      "",
      "/sign-in/reset",
    );
  });

  it("gives it once", () => {
    const b = browser(`#token=${TOKEN}`);
    takeResetToken(b.location, b.history);
    expect(takeResetToken(b.location, b.history)).toBeNull();
  });

  it.each([
    "#token=",
    "#token=short",
    `#token=${TOKEN}&next=https://evil.test`,
    `#token=${"x".repeat(200)}`,
    "#token=<script>",
    `#other=${TOKEN}`,
  ])("rejects %j, and still clears it", (hash) => {
    const b = browser(hash);
    expect(takeResetToken(b.location, b.history)).toBeNull();
    expect(b.history.replaceState).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a fragment", () => {
    const b = browser("");
    expect(takeResetToken(b.location, b.history)).toBeNull();
    expect(b.history.replaceState).not.toHaveBeenCalled();
  });
});

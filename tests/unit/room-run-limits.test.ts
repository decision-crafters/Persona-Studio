import { describe, expect, it } from "vitest";
import {
  DEFAULT_RUN_LIMITS,
  RUN_LIMIT_BOUNDS,
  parseRunLimits,
} from "@/lib/server/rooms/runs/limits";

/** 003 T002 (FR-008, research R7): a room run's limits, defaults and bounds. */
describe("room run limits", () => {
  it("defaults to 6 rounds, 30 minutes and 200,000 tokens", () => {
    expect(DEFAULT_RUN_LIMITS).toEqual({
      rounds: 6,
      minutes: 30,
      tokens: 200_000,
    });
    expect(parseRunLimits(undefined)).toEqual({
      ok: true,
      limits: DEFAULT_RUN_LIMITS,
    });
    expect(parseRunLimits({ rounds: 3 })).toEqual({
      ok: true,
      limits: { rounds: 3, minutes: 30, tokens: 200_000 },
    });
  });

  it("bounds rounds 1–20, minutes 5–120 and tokens 20,000–1,000,000", () => {
    expect(RUN_LIMIT_BOUNDS).toEqual({
      rounds: [1, 20],
      minutes: [5, 120],
      tokens: [20_000, 1_000_000],
    });
    for (const ok of [
      { rounds: 1, minutes: 5, tokens: 20_000 },
      { rounds: 20, minutes: 120, tokens: 1_000_000 },
    ])
      expect(parseRunLimits(ok)).toEqual({ ok: true, limits: ok });
    for (const bad of [
      { rounds: 0 },
      { rounds: 21 },
      { minutes: 4 },
      { minutes: 121 },
      { tokens: 19_999 },
      { tokens: 1_000_001 },
      { rounds: 2.5 },
      { rounds: "6" },
    ])
      expect(parseRunLimits(bad)).toMatchObject({ ok: false });
  });
});

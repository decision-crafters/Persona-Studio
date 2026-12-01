import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROOM_TURN_LIMIT_MS } from "@/lib/server/rooms/turn-limit";

/**
 * 021, after the second trial: slow models were cut off at 50 seconds. A turn gets over
 * four minutes, and still stops early enough to save its reply and close the round (#15).
 */
describe("the room turn's time limit", () => {
  const route = readFileSync("app/api/rooms/[roomId]/turn/route.ts", "utf8");
  const maxDuration = Number(
    /export const maxDuration = (\d+);/.exec(route)?.[1],
  );
  it("gives a turn at least four minutes", () => {
    expect(ROOM_TURN_LIMIT_MS).toBeGreaterThanOrEqual(240_000);
  });
  it("stops it at least 20 seconds before the platform does", () => {
    expect(maxDuration).toBe(300);
    expect(maxDuration * 1000 - ROOM_TURN_LIMIT_MS).toBeGreaterThanOrEqual(
      20_000,
    );
  });
  it("is the limit the route uses", () => {
    expect(route).toContain(
      "requestSignal(request, { timeoutMs: ROOM_TURN_LIMIT_MS })",
    );
  });
  it("is no longer than a run's turn", () => {
    const steps = readFileSync("lib/server/rooms/runs/steps.ts", "utf8");
    const minutes = Number(
      /TURN_TIMEOUT_MS = (\d+) \* 60_000/.exec(steps)?.[1],
    );
    expect(ROOM_TURN_LIMIT_MS).toBeLessThanOrEqual(minutes * 60_000);
  });
});

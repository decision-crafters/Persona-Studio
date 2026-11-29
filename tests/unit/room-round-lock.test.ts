import { describe, expect, it } from "vitest";
import { FINISH_STUCK_MS, finishingStep } from "@/lib/chat/room-round-lock";

/**
 * Bug room-round-stays-running (#15, client side): once every turn has ended on the
 * page, the room stays locked until the server confirms the round has closed. The page
 * never unlocks on its own view alone, so Send, Discuss and Draft can't be refused by a
 * round the server still holds, and Stop stays available meanwhile.
 */
describe("finishingStep", () => {
  const base = {
    finishingRoundId: "r1",
    serverRoundId: "r1" as string | null,
    fresh: true,
    elapsedMs: 0,
  };

  it("waits for fresh data from the server before deciding", () => {
    expect(finishingStep({ ...base, serverRoundId: null, fresh: false })).toBe(
      "wait",
    );
  });

  it("releases once fresh data shows the round closed", () => {
    expect(finishingStep({ ...base, serverRoundId: null })).toBe("release");
  });

  it("releases when the server has moved on to another round", () => {
    expect(finishingStep({ ...base, serverRoundId: "r2" })).toBe("release");
  });

  it("keeps waiting while the server still holds this round", () => {
    expect(finishingStep({ ...base, elapsedMs: 5_000 })).toBe("wait");
  });

  it("says the round is stuck after a while, without unlocking", () => {
    expect(finishingStep({ ...base, elapsedMs: FINISH_STUCK_MS + 1 })).toBe(
      "stuck",
    );
    // Stale data never unlocks the room, however long it has been.
    expect(
      finishingStep({
        ...base,
        serverRoundId: null,
        fresh: false,
        elapsedMs: FINISH_STUCK_MS + 1,
      }),
    ).toBe("stuck");
  });
});

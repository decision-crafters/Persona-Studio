import { describe, expect, it } from "vitest";
import {
  firstOfRunRounds,
  runRoundOf,
} from "@/lib/server/rooms/runs/round-labels";

/** #203: a run's round labels show the round limit and appear once per round. */
describe("run round labels", () => {
  const isRun = (id: string) => id.startsWith("run-");

  it("labels each run round once, at its first message", () => {
    expect([
      ...firstOfRunRounds(["run-1", "run-1", "run-2", "run-2"], isRun),
    ]).toEqual([0, 2]);
  });

  it("doesn't repeat the label after an owner message mid-round", () => {
    // The owner's message belongs to no round.
    const ids = ["run-1", undefined, "run-1", "run-2"];
    expect([...firstOfRunRounds(ids, isRun)]).toEqual([0, 3]);
  });

  it("ignores rounds that aren't a run's", () => {
    expect([...firstOfRunRounds(["chat-1", "run-1"], isRun)]).toEqual([1]);
  });

  it("shows the round limit, not the rounds done so far", () => {
    expect(runRoundOf(2, 6)).toBe("2 of 6");
    expect(runRoundOf(1, undefined)).toBe("1");
  });
});

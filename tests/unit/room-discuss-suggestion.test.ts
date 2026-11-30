import { describe, expect, it } from "vitest";
import { suggestsDiscuss } from "@/lib/server/rooms/uptake";

/** 021 T015 (FR-018, D9; quickstart V16). */
const round = {
  id: "r1",
  kind: "message" as const,
  style: "independent" as const,
  status: "complete" as const,
  runPosition: null,
};
const reply = (authorId: string | null, o: object = {}) => ({
  roundId: "r1",
  authorId,
  completed: true,
  hasText: true,
  ...o,
});
const two = [reply("ann"), reply("ben")];
const base = { uptake: true, rounds: [round], replies: two };

describe("suggestsDiscuss", () => {
  it.each<[string, Partial<Parameters<typeof suggestsDiscuss>[0]>, boolean]>([
    ["an owner's independent round with two replies", {}, true],
    ["uptake off", { uptake: false }, false],
    ["no rounds", { rounds: [] }, false],
    ["one reply", { replies: [reply("ann")] }, false],
    [
      "two replies by one member",
      { replies: [reply("ann"), reply("ann")] },
      false,
    ],
    [
      "a failed reply doesn't count",
      { replies: [reply("ann"), reply("ben", { completed: false })] },
      false,
    ],
    [
      "an empty reply doesn't count",
      { replies: [reply("ann"), reply("ben", { hasText: false })] },
      false,
    ],
    [
      "a deleted author doesn't count",
      { replies: [reply("ann"), reply(null)] },
      false,
    ],
    [
      "replies of another round don't count",
      { replies: [reply("ann"), reply("ben", { roundId: "r0" })] },
      false,
    ],
    ["stopped", { rounds: [{ ...round, status: "stopped" }] }, false],
    ["still running", { rounds: [{ ...round, status: "running" }] }, false],
    ["in turn", { rounds: [{ ...round, style: "in_turn" }] }, false],
    ["discuss", { rounds: [{ ...round, kind: "discuss" }] }, false],
    ["a run's round", { rounds: [{ ...round, runPosition: 1 }] }, false],
    [
      "only the latest round counts",
      { rounds: [round, { ...round, id: "r2", kind: "discuss" }] },
      false,
    ],
    [
      "an earlier discuss doesn't matter",
      { rounds: [{ ...round, id: "r0", kind: "discuss" }, round] },
      true,
    ],
  ])("%s", (_n, over, want) => {
    expect(suggestsDiscuss({ ...base, ...over })).toBe(want);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { accountEvents, deployment, user } from "@/lib/server/db/schema";
import { tablesWithRows } from "../races/account-races";
import {
  committedIn,
  exitCode,
  RACES,
  refusal,
  runSessionGrantRaces,
} from "../races/session-grant-races";
import { seedUser } from "./helpers";

/**
 * 027 T030: checks the race harness itself. PGlite has one connection, so the races pass here
 * whatever the locks do, and the removed-lock checks must come out inconclusive, not passed.
 * Only `pnpm session-grants:races` on a disposable real Postgres proves anything.
 */
beforeEach(async () => {
  // As 019's harness test: this file's database starts empty, owners take their rows along.
  const db = await getDb();
  await db.delete(deployment);
  await db.delete(user);
  await db.delete(accountEvents);
});

describe("session grant race harness", () => {
  it("runs every race, says it proves nothing here, and leaves no rows behind", async () => {
    const db = await getDb();
    const lines: string[] = [];
    const results = await runSessionGrantRaces([db, db], 1, (l) =>
      lines.push(l),
    );
    expect(results).toHaveLength(Object.keys(RACES).length + 3);
    expect(results.filter((r) => r.outcome === "fail")).toEqual([]);
    expect(results.slice(0, -3).map((r) => r.outcome)).toEqual(
      Object.keys(RACES).map(() => "pass"),
    );
    expect(results.slice(-3).map((r) => r.outcome)).toEqual([
      "inconclusive",
      "inconclusive",
      "inconclusive",
    ]);
    expect(exitCode(results)).toBe(3);
    expect(await tablesWithRows(db)).toEqual([]);
    // One line a race, and the long session's measure (the owner's #136 review).
    expect(lines).toHaveLength(results.length + 1);
    expect(lines.at(-1)).toMatch(
      /^MEASURE +a long session: 400 results: [\d.]+ ms a call/,
    );
  }, 120_000);

  it("refuses a database that holds data", async () => {
    const db = await getDb();
    await seedUser();
    expect(await refusal(db)).toMatch(/holds data/);
    await expect(runSessionGrantRaces([db, db], 1, () => {})).rejects.toThrow(
      /holds data/,
    );
  });
});

/** How the harness reads a snapshot (CodeRabbit, #137). */
describe("committedIn", () => {
  it("below the snapshot's xmin: committed", () => {
    expect(committedIn("100:110:", "99")).toBe(true);
  });
  it("between xmin and xmax, not in progress: committed", () => {
    expect(committedIn("100:110:103,105", "104")).toBe(true);
  });
  it("in progress, or from xmax on: not committed", () => {
    expect(committedIn("100:110:103,105", "103")).toBe(false);
    expect(committedIn("100:110:", "110")).toBe(false);
    expect(committedIn("100:110:", "120")).toBe(false);
  });
  it("takes the snapshot's epoch", () => {
    const epoch = 2 ** 32;
    expect(committedIn(`${epoch + 100}:${epoch + 110}:`, "99")).toBe(true);
    expect(committedIn(`${epoch + 100}:${epoch + 110}:`, "112")).toBe(false);
  });
});

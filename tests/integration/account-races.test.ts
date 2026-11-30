import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { accountEvents, user } from "@/lib/server/db/schema";
import {
  exitCode,
  RACES,
  runAccountRaces,
  tablesWithRows,
} from "../races/account-races";
import { seedUser } from "./helpers";

/**
 * 019 T053: checks the race harness itself. PGlite has one connection, so the races pass
 * here whatever the locks do, and the removed-lock checks must come out inconclusive. Only
 * `pnpm account:races` on a real database proves anything.
 */
beforeEach(async () => {
  const db = await getDb();
  await db.delete(user);
  await db.delete(accountEvents);
});

describe("account race harness", () => {
  it("runs every race, says it proves nothing here, and leaves no rows", async () => {
    const db = await getDb();
    const lines: string[] = [];
    const results = await runAccountRaces([db, db], 1, (l) => lines.push(l));
    expect(results).toHaveLength(Object.keys(RACES).length + 2);
    expect(results.filter((r) => r.outcome === "fail")).toEqual([]);
    expect(results.slice(-2).map((r) => r.outcome)).toEqual([
      "inconclusive",
      "inconclusive",
    ]);
    expect(exitCode(results)).toBe(3);
    expect(await tablesWithRows(db)).toEqual([]);
    expect(lines).toHaveLength(results.length);
  }, 60_000);

  it("notices a database that isn't empty", async () => {
    const db = await getDb();
    expect(await tablesWithRows(db)).toEqual([]);
    await seedUser();
    expect(await tablesWithRows(db)).toEqual(["user"]);
  });

  it("fails before it is inconclusive, and passes only when all do", () => {
    const r = (outcome: "pass" | "fail" | "inconclusive") => ({
      name: "x",
      outcome,
      detail: "",
    });
    expect(exitCode([r("pass"), r("pass")])).toBe(0);
    expect(exitCode([r("pass"), r("inconclusive")])).toBe(3);
    expect(exitCode([r("inconclusive"), r("fail")])).toBe(1);
  });

  it("takes no argument or environment variable, and checks before writing", () => {
    const src = readFileSync("scripts/account-races.ts", "utf8");
    expect(src).not.toMatch(/process\.env|argv|getDb\(/);
    expect(src.indexOf("tablesWithRows(dbs[0])")).toBeLessThan(
      src.indexOf("runAccountRaces(dbs"),
    );
    expect(src).toMatch(/if \(used\.length\)/);
  });
});

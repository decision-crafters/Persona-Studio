import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { accountEvents, deployment, user } from "@/lib/server/db/schema";
import {
  allTables,
  clear,
  exitCode,
  RACES,
  refusal,
  runAccountRaces,
  tablesWithRows,
  without,
} from "../races/account-races";
import { getTableName } from "drizzle-orm";
import { takeAccountEvent } from "@/lib/server/account/limits";
import { OLD, studio } from "./account-reset-helpers";
import { seedUser } from "./helpers";

const SECRET = "synthetic";

/**
 * 019 T053: checks the race harness itself. PGlite has one connection, so the races pass
 * here whatever the locks do, and the removed-lock checks must come out inconclusive. Only
 * `pnpm account:races` on a real database proves anything.
 */
beforeEach(async () => {
  const db = await getDb();
  await db.delete(deployment);
  await db.delete(user);
  await db.delete(accountEvents);
});

describe("account race harness", () => {
  it("runs every race, says it proves nothing here, and leaves no rows", async () => {
    const db = await getDb();
    const lines: string[] = [];
    const results = await runAccountRaces([db, db], 1, (l) => lines.push(l));
    expect(results).toHaveLength(Object.keys(RACES).length + 4);
    expect(results.filter((r) => r.outcome === "fail")).toEqual([]);
    // the two removed-lock checks, then the two lock-wait checks (T055)
    expect(results.slice(-4).map((r) => r.outcome)).toEqual([
      "inconclusive",
      "inconclusive",
      "inconclusive",
      "inconclusive",
    ]);
    expect(results.slice(-2).map((r) => r.detail)).toEqual([
      "one connection: no lock wait can happen here",
      "one connection: no lock wait can happen here",
    ]);
    expect(exitCode(results)).toBe(3);
    expect(await tablesWithRows(db)).toEqual([]);
    expect(lines).toHaveLength(results.length);
  }, 60_000);

  it("refuses a database that holds data, and changes none of it", async () => {
    const s = await studio(); // a working studio: owner, sessions, deployment
    await s.link(); // and a reset link, and counted events
    const everything = async () => {
      const out: Record<string, unknown> = {};
      for (const t of allTables())
        out[getTableName(t)] = await s.db.select().from(t);
      return out;
    };
    const before = await everything();
    expect(await refusal(s.db)).toMatch(/holds data/);
    await expect(runAccountRaces([s.db, s.db], 1, () => {})).rejects.toThrow(
      /holds data/,
    );
    expect(await everything()).toEqual(before);
    expect(await s.signsIn(OLD)).toBe(true);
  });

  it("cleans up only what it made", async () => {
    const db = await getDb();
    const other = await seedUser();
    await db
      .insert(accountEvents)
      .values({ kind: "test_email", createdAt: new Date(Date.now() - 60_000) });
    const mine = await seedUser();
    await clear(db, { owners: [mine], since: new Date() });
    expect((await db.select().from(user)).map((u) => u.id)).toEqual([other]);
    expect(await db.select().from(accountEvents)).toHaveLength(1);
  });

  it("calls a database error an error, never a failed race", async () => {
    const db = await getDb();
    const broken = new Proxy(db, {
      get(target, prop) {
        if (prop === "transaction")
          return async () => {
            throw new Error(
              `Connection terminated: postgresql://u:${SECRET}@h/d`,
            );
          };
        const v = Reflect.get(target, prop);
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    const lines: string[] = [];
    const results = await runAccountRaces([broken, broken], 1, (l) =>
      lines.push(l),
    );
    expect(results.some((r) => r.outcome === "error")).toBe(true);
    expect(
      results.filter((r) => r.name === "30 takes of one limit at once"),
    ).toMatchObject([{ outcome: "error" }]);
    expect(
      results.filter((r) => /removed/.test(r.name)).map((r) => r.outcome),
    ).toEqual(["error", "error", "error"]);
    expect(
      results.filter((r) => r.name === "a lock wait past the timeout"),
    ).toMatchObject([{ outcome: "error" }]);
    expect(lines.join("\n")).not.toContain(SECRET);
  });

  it("keeps the code's isolation level when it removes a lock", async () => {
    const seen: unknown[] = [];
    const db = await getDb();
    const spy = new Proxy(db, {
      get(target, prop) {
        const v = Reflect.get(target, prop);
        if (prop === "transaction")
          return (fn: never, config: unknown) => {
            seen.push(config);
            return target.transaction(fn, config as never);
          };
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    await takeAccountEvent(without(spy, "advisory"), { kind: "test_email" });
    expect(seen).toEqual([{ isolationLevel: "read committed" }]);
  });

  it("notices a database that isn't empty", async () => {
    const db = await getDb();
    expect(await tablesWithRows(db)).toEqual([]);
    await seedUser();
    expect(await tablesWithRows(db)).toEqual(["user"]);
  });

  it("fails before it is inconclusive, and passes only when all do", () => {
    const r = (outcome: "pass" | "fail" | "error" | "inconclusive") => ({
      name: "x",
      outcome,
      detail: "",
    });
    expect(exitCode([r("pass"), r("pass")])).toBe(0);
    expect(exitCode([r("pass"), r("inconclusive")])).toBe(3);
    expect(exitCode([r("pass"), r("error")])).toBe(3);
    expect(exitCode([r("error"), r("inconclusive"), r("fail")])).toBe(1);
  });

  it("takes no argument or environment variable, and checks before writing", () => {
    const src = readFileSync("scripts/account-races.ts", "utf8");
    expect(src).not.toMatch(/process\.env|argv|getDb\(/);
    expect(src.indexOf("refusal(dbs[0])")).toBeGreaterThan(0);
    expect(src.indexOf("refusal(dbs[0])")).toBeLessThan(
      src.indexOf("runAccountRaces(dbs"),
    );
    // The driver settings production uses (lib/server/db/client.ts).
    expect(src).toContain("neonConfig.poolQueryViaFetch = true");
    expect(src).toMatch(/Node 24/);
  });
});

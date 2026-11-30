import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import { scheduledRuns } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import { createSchedule, runScheduleNow } from "@/lib/server/schedules/service";
import { seedUser } from "./helpers";

/**
 * #43: Run now checks for an active run and the daily limit, and claims, under the
 * schedule's run lock at READ COMMITTED, so presses at once start one run, not one each.
 */
// Thursday 12 November 2026, 07:00 in London (GMT).
const NOW = new Date("2026-11-12T07:00:00.000Z");

const level = async (db: { execute: Db["execute"] }) =>
  (
    (await db.execute(
      sql`select current_setting('transaction_isolation') as level`,
    )) as unknown as { rows: { level: string }[] }
  ).rows[0].level;

/** Reports the isolation level each transaction actually ran at. */
function watched(db: Db) {
  const levels: string[] = [];
  const proxy = new Proxy(db, {
    get(target, prop) {
      const v = Reflect.get(target, prop);
      if (prop !== "transaction")
        return typeof v === "function" ? v.bind(target) : v;
      return (fn: (tx: never) => unknown, config: never) =>
        target.transaction(async (tx) => {
          const result = await fn(tx as never);
          levels.push(await level(tx as never));
          return result as never;
        }, config);
    },
  });
  return { proxy, levels };
}

describe("Run now pressed at once (#43)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  const dispatched: string[] = [];
  const runNowOpts = {
    now: () => NOW,
    dispatch: async (id: string) => {
      dispatched.push(id);
    },
  };
  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Pip" })).id;
    dispatched.length = 0;
  });

  const schedule = async () => {
    const r = await createSchedule(
      db,
      ownerId,
      {
        personaId,
        name: "Morning briefing",
        instructions: "Summarise what changed.",
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
        maxRunsPerDay: 1,
      },
      { now: () => NOW },
    );
    if (!r.ok) throw new Error(r.error.message);
    return r.data;
  };
  const runsOf = (scheduleId: string) =>
    db
      .select()
      .from(scheduledRuns)
      .where(
        and(
          eq(scheduledRuns.ownerId, ownerId),
          eq(scheduledRuns.scheduleId, scheduleId),
        ),
      );

  it("starts one run however many presses arrive together", async () => {
    const s = await schedule();
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        runScheduleNow(db, ownerId, { id: s.id }, runNowOpts),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await runsOf(s.id)).toHaveLength(1);
    expect(dispatched).toHaveLength(1);
  });

  describe.each(["repeatable read", "serializable"])(
    "with the database's default at %s",
    (setting) => {
      afterEach(async () => {
        await db.execute(
          sql`set default_transaction_isolation = 'read committed'`,
        );
      });

      it("checks and claims at read committed", async () => {
        const s = await schedule();
        await db.execute(
          sql.raw(`set default_transaction_isolation = '${setting}'`),
        );
        expect(await level(db)).toBe(setting);
        const { proxy, levels } = watched(db);
        const r = await runScheduleNow(
          proxy,
          ownerId,
          { id: s.id },
          runNowOpts,
        );
        expect(r.ok).toBe(true);
        expect(levels).toEqual(["read committed"]);
      });
    },
  );
});

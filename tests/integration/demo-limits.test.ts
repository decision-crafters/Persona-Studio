import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { demoRateCounters } from "@/lib/server/db/schema";
import { consumeDemoAllowance, demoLimits } from "@/lib/server/demo/limits";

/**
 * 016 T005 (FR-012, research R7, data-model): the sandbox's limits. Per visitor, 20
 * messages and 5 lookups an hour; in total, 500 messages and 100 lookups a UTC day.
 */
const visitor = (n: number) => n.toString(16).padStart(64, "0");
const at = new Date("2026-11-28T10:15:00Z");

async function rows() {
  const db = await getDb();
  return db.select().from(demoRateCounters);
}

describe("demo limits", () => {
  it("has the clarified defaults, changeable by env", () => {
    expect(demoLimits({})).toEqual({
      visitor: { demo_message: 20, demo_lookup: 5 },
      total: { demo_message: 500, demo_lookup: 100 },
    });
    expect(
      demoLimits({
        DEMO_RATE_MESSAGES_PER_HOUR: "2",
        DEMO_RATE_LOOKUPS_PER_HOUR: "1",
        DEMO_RATE_MESSAGES_PER_DAY: "7",
        DEMO_RATE_LOOKUPS_PER_DAY: "3",
      }),
    ).toEqual({
      visitor: { demo_message: 2, demo_lookup: 1 },
      total: { demo_message: 7, demo_lookup: 3 },
    });
    // Nonsense falls back to the default.
    expect(
      demoLimits({ DEMO_RATE_MESSAGES_PER_HOUR: "-1" }).visitor.demo_message,
    ).toBe(20);
  });

  it("refuses a visitor past their hourly limit, with the time to wait", async () => {
    const db = await getDb();
    const env = { DEMO_RATE_MESSAGES_PER_HOUR: "3" };
    for (let i = 0; i < 3; i++)
      expect(
        await consumeDemoAllowance(db, visitor(1), "demo_message", {
          now: at,
          env,
        }),
      ).toEqual({ ok: true });
    const refused = await consumeDemoAllowance(db, visitor(1), "demo_message", {
      now: at,
      env,
    });
    expect(refused).toEqual({
      ok: false,
      reason: "demo_limit",
      retryAfter: 45 * 60,
    });
    // Another visitor is unaffected.
    expect(
      await consumeDemoAllowance(db, visitor(2), "demo_message", {
        now: at,
        env,
      }),
    ).toEqual({ ok: true });
    // The next hour is a new window.
    expect(
      await consumeDemoAllowance(db, visitor(1), "demo_message", {
        now: new Date("2026-11-28T11:00:00Z"),
        env,
      }),
    ).toEqual({ ok: true });
  });

  it("checks the total first, and a busy refusal doesn't charge the visitor", async () => {
    const db = await getDb();
    const env = {
      DEMO_RATE_LOOKUPS_PER_DAY: "2",
      DEMO_RATE_LOOKUPS_PER_HOUR: "5",
    };
    const now = new Date("2026-11-27T22:00:00Z");
    expect(
      await consumeDemoAllowance(db, visitor(3), "demo_lookup", { now, env }),
    ).toEqual({
      ok: true,
    });
    expect(
      await consumeDemoAllowance(db, visitor(4), "demo_lookup", { now, env }),
    ).toEqual({
      ok: true,
    });
    const busy = await consumeDemoAllowance(db, visitor(5), "demo_lookup", {
      now,
      env,
    });
    expect(busy).toEqual({
      ok: false,
      reason: "demo_busy",
      retryAfter: 2 * 60 * 60,
    });
    const charged = (await rows()).filter(
      (r) => r.key === visitor(5) && r.action === "demo_lookup",
    );
    expect(charged).toEqual([]);
  });

  it("a visitor past their own limit doesn't use up the total", async () => {
    const db = await getDb();
    const env = {
      DEMO_RATE_MESSAGES_PER_HOUR: "1",
      DEMO_RATE_MESSAGES_PER_DAY: "3",
    };
    const now = new Date("2026-11-26T09:00:00Z");
    expect(
      await consumeDemoAllowance(db, visitor(9), "demo_message", { now, env }),
    ).toEqual({
      ok: true,
    });
    for (let i = 0; i < 5; i++)
      expect(
        await consumeDemoAllowance(db, visitor(9), "demo_message", {
          now,
          env,
        }),
      ).toMatchObject({ ok: false, reason: "demo_limit" });
    // Two other visitors still fit in the total of 3.
    for (const v of [10, 11])
      expect(
        await consumeDemoAllowance(db, visitor(v), "demo_message", {
          now,
          env,
        }),
      ).toEqual({ ok: true });
  });

  it("refuses everything when a limit is 0", async () => {
    const db = await getDb();
    expect(
      await consumeDemoAllowance(db, visitor(6), "demo_message", {
        now: at,
        env: { DEMO_RATE_MESSAGES_PER_DAY: "0" },
      }),
    ).toMatchObject({ ok: false, reason: "demo_busy" });
  });

  it("deletes old windows of the action for any key as it writes", async () => {
    const db = await getDb();
    const old = new Date("2026-11-20T08:30:00Z");
    await consumeDemoAllowance(db, visitor(7), "demo_message", { now: old });
    expect((await rows()).some((r) => r.key === visitor(7))).toBe(true);
    // A different visitor writes days later: the one-time visitor's row is removed.
    await consumeDemoAllowance(db, visitor(8), "demo_message", {
      now: new Date("2026-11-28T12:00:00Z"),
    });
    expect((await rows()).some((r) => r.key === visitor(7))).toBe(false);
  });

  it("only accepts visitor keys, 'untrusted' and 'all', and the two actions", async () => {
    const db = await getDb();
    const ws = new Date("2026-11-28T10:00:00Z");
    await expect(
      db.insert(demoRateCounters).values({
        key: "203.0.113.7",
        action: "demo_message",
        windowStart: ws,
        count: 1,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(demoRateCounters).values({
        key: "untrusted",
        action: "chat_reply",
        windowStart: ws,
        count: 1,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(demoRateCounters).values({
        key: "all",
        action: "demo_lookup",
        windowStart: ws,
        count: -1,
      }),
    ).rejects.toThrow();
    // The table has no owner column.
    const cols = await db.execute(
      sql`select column_name from information_schema.columns where table_name = 'demo_rate_counters'`,
    );
    const names = (
      (cols as { rows: { column_name: string }[] }).rows ?? []
    ).map((c) => c.column_name);
    expect(names).toContain("key");
    expect(names).not.toContain("owner_id");
  });
});

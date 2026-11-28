import { and, eq, lt, ne, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { demoRateCounters } from "../db/schema";
import { fixedWindow } from "../rate-limit";

/**
 * The sandbox's limits (016 FR-012, research R7). Per visitor: 20 messages and 5 lookups
 * an hour. For the whole sandbox: 500 messages and 100 lookups a UTC day. Each can be
 * changed with an environment variable.
 *
 * The total is checked first; when it's used up the visitor isn't charged, and a visitor
 * refused by their own limit gives the total back, so one visitor can't drain it. Each check is
 * one conditional upsert, so concurrent requests can't overshoot. On each write, rows of
 * the action older than two windows are deleted for any key, so a visitor who never
 * returns leaves nothing behind (analyze U1).
 */
export type DemoAction = "demo_message" | "demo_lookup";
type Env = Record<string, string | undefined>;

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
export const TOTAL_KEY = "all";

const DEFAULTS = {
  visitor: {
    demo_message: ["DEMO_RATE_MESSAGES_PER_HOUR", 20],
    demo_lookup: ["DEMO_RATE_LOOKUPS_PER_HOUR", 5],
  },
  total: {
    demo_message: ["DEMO_RATE_MESSAGES_PER_DAY", 500],
    demo_lookup: ["DEMO_RATE_LOOKUPS_PER_DAY", 100],
  },
} as const;

function read(env: Env, name: string, fallback: number): number {
  const raw = env[name];
  const n = raw === undefined || raw === "" ? NaN : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

export function demoLimits(env: Env = process.env) {
  const pick = (scope: "visitor" | "total") => {
    const [m, mDefault] = DEFAULTS[scope].demo_message;
    const [l, lDefault] = DEFAULTS[scope].demo_lookup;
    return {
      demo_message: read(env, m, mDefault),
      demo_lookup: read(env, l, lDefault),
    };
  };
  return { visitor: pick("visitor"), total: pick("total") };
}

export type DemoAllowance =
  | { ok: true }
  | { ok: false; reason: "demo_busy" | "demo_limit"; retryAfter: number };

async function take(
  db: Db,
  key: string,
  action: DemoAction,
  limit: number,
  windowMs: number,
  now: Date,
): Promise<{ ok: boolean; retryAfter: number }> {
  const { start, retryAfterSeconds } = fixedWindow(now, windowMs);
  if (limit <= 0) return { ok: false, retryAfter: retryAfterSeconds };
  const rows = await db
    .insert(demoRateCounters)
    .values({ key, action, windowStart: start, count: 1 })
    .onConflictDoUpdate({
      target: [
        demoRateCounters.key,
        demoRateCounters.action,
        demoRateCounters.windowStart,
      ],
      set: { count: sql`${demoRateCounters.count} + 1` },
      setWhere: sql`${demoRateCounters.count} < ${limit}`,
    })
    .returning({ count: demoRateCounters.count });
  return { ok: rows.length > 0, retryAfter: retryAfterSeconds };
}

async function cleanUp(db: Db, action: DemoAction, now: Date) {
  const hour = fixedWindow(now, HOUR).start.getTime();
  const day = fixedWindow(now, DAY).start.getTime();
  await db
    .delete(demoRateCounters)
    .where(
      and(
        eq(demoRateCounters.action, action),
        ne(demoRateCounters.key, TOTAL_KEY),
        lt(demoRateCounters.windowStart, new Date(hour - 2 * HOUR)),
      ),
    );
  await db
    .delete(demoRateCounters)
    .where(
      and(
        eq(demoRateCounters.action, action),
        eq(demoRateCounters.key, TOTAL_KEY),
        lt(demoRateCounters.windowStart, new Date(day - 2 * DAY)),
      ),
    );
}

export async function consumeDemoAllowance(
  db: Db,
  visitor: string,
  action: DemoAction,
  { now = new Date(), env = process.env }: { now?: Date; env?: Env } = {},
): Promise<DemoAllowance> {
  const limits = demoLimits(env);
  try {
    const total = await take(
      db,
      TOTAL_KEY,
      action,
      limits.total[action],
      DAY,
      now,
    );
    if (!total.ok)
      return { ok: false, reason: "demo_busy", retryAfter: total.retryAfter };
    const mine = await take(
      db,
      visitor,
      action,
      limits.visitor[action],
      HOUR,
      now,
    );
    if (!mine.ok) {
      // Give the total back, so one visitor past their limit can't use up everyone's.
      await db
        .update(demoRateCounters)
        .set({ count: sql`${demoRateCounters.count} - 1` })
        .where(
          and(
            eq(demoRateCounters.key, TOTAL_KEY),
            eq(demoRateCounters.action, action),
            eq(demoRateCounters.windowStart, fixedWindow(now, DAY).start),
            sql`${demoRateCounters.count} > 0`,
          ),
        );
      return { ok: false, reason: "demo_limit", retryAfter: mine.retryAfter };
    }
    return { ok: true };
  } finally {
    await cleanUp(db, action, now);
  }
}

/** The visitor-facing sentence for a refusal (contracts/demo-chat.md). */
export function demoLimitMessage(a: Exclude<DemoAllowance, { ok: true }>) {
  if (a.reason === "demo_busy") return "The demo is busy. Try again later.";
  const minutes = Math.max(1, Math.ceil(a.retryAfter / 60));
  return `You've reached the demo's limit. Try again in ${minutes} min.`;
}

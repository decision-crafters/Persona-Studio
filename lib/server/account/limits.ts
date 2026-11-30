import "server-only";
import { and, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { accountEvents } from "../db/schema";
import { READ_COMMITTED } from "./isolation";

/**
 * Limits on account recovery and password changes (019 FR-009, FR-016, FR-018, threat row
 * AC6). Rolling, not fixed windows: a fixed hour would allow twice the limit across its
 * boundary. Constants, so no setting can raise them. A slot is taken before the action and
 * never given back, so failures can't be used to exceed a limit.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type AccountEvent =
  | { kind: "reset_request" | "reset_failure"; clientKey: string }
  | { kind: "reset_email" | "test_email" | "change_attempt" };

type Scope = "client" | "total";
type Limit = { scope: Scope; limit: number; windowMs: number };

/** Checked in order, so a client hears about its own limit before the total. */
const LIMITS: Record<AccountEvent["kind"], Limit[]> = {
  reset_request: [
    { scope: "client", limit: 5, windowMs: HOUR },
    { scope: "total", limit: 200, windowMs: HOUR },
  ],
  reset_failure: [
    { scope: "client", limit: 20, windowMs: HOUR },
    { scope: "total", limit: 1000, windowMs: HOUR },
  ],
  reset_email: [
    { scope: "total", limit: 3, windowMs: HOUR },
    { scope: "total", limit: 10, windowMs: DAY },
  ],
  test_email: [{ scope: "total", limit: 3, windowMs: HOUR }],
  change_attempt: [{ scope: "total", limit: 5, windowMs: 15 * MINUTE }],
};

export type AccountEventResult =
  { ok: true } | { ok: false; scope: Scope; retryAfterSeconds: number };

/**
 * Takes one slot, or says which limit refused it. The lock makes concurrent requests on
 * any server instance count one at a time, and is released when the transaction ends.
 */
export async function takeAccountEvent(
  db: Db,
  event: AccountEvent,
  now: Date = new Date(),
): Promise<AccountEventResult> {
  const clientKey = "clientKey" in event ? event.clientKey : null;
  const ago = (ms: number) => new Date(now.getTime() - ms);
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`account_events:${event.kind}`}))`,
    );
    // Skips rows another kind's transaction is already pruning, so the two can't deadlock.
    const expired = tx
      .select({ id: accountEvents.id })
      .from(accountEvents)
      .where(lte(accountEvents.createdAt, ago(DAY)))
      .for("update", { skipLocked: true });
    await tx.delete(accountEvents).where(inArray(accountEvents.id, expired));

    for (const { scope, limit, windowMs } of LIMITS[event.kind]) {
      // The limit-th newest event in the window: if there is one, the window is full
      // until it leaves.
      const [blocking] = await tx
        .select({ createdAt: accountEvents.createdAt })
        .from(accountEvents)
        .where(
          and(
            eq(accountEvents.kind, event.kind),
            gt(accountEvents.createdAt, ago(windowMs)),
            scope === "client" && clientKey !== null
              ? eq(accountEvents.clientKey, clientKey)
              : undefined,
          ),
        )
        .orderBy(desc(accountEvents.createdAt))
        .offset(limit - 1)
        .limit(1);
      if (blocking) {
        const wait = blocking.createdAt.getTime() + windowMs - now.getTime();
        return {
          ok: false,
          scope,
          retryAfterSeconds: Math.max(1, Math.ceil(wait / 1000)),
        };
      }
    }
    await tx
      .insert(accountEvents)
      .values({ kind: event.kind, clientKey, createdAt: now });
    return { ok: true };
  }, READ_COMMITTED);
}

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
 * The longest a request waits for a kind's lock (T055; review of #40, N2). Past it the
 * request is refused and its transaction ends, so a flood can't hold the pool's
 * connections in a queue behind one lock.
 */
export const LOCK_TIMEOUT_MS = 2000;

/** Postgres's code for a lock wait that passed lock_timeout. */
const LOCK_NOT_AVAILABLE = "55P03";

type Reader = Pick<Db, "select">;

/** The first limit the event would break, in LIMITS order: the client's own first. */
async function firstFull(
  db: Reader,
  event: AccountEvent,
  now: Date,
): Promise<Exclude<AccountEventResult, { ok: true }> | null> {
  const clientKey = "clientKey" in event ? event.clientKey : null;
  for (const { scope, limit, windowMs } of LIMITS[event.kind]) {
    // The limit-th newest event in the window: if there is one, the window is full
    // until it leaves.
    const [blocking] = await db
      .select({ createdAt: accountEvents.createdAt })
      .from(accountEvents)
      .where(
        and(
          eq(accountEvents.kind, event.kind),
          gt(accountEvents.createdAt, new Date(now.getTime() - windowMs)),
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
  return null;
}

function isLockTimeout(e: unknown): boolean {
  for (
    let x = e as { code?: unknown; cause?: unknown } | undefined, i = 0;
    x && i < 4;
    i++
  ) {
    if (x.code === LOCK_NOT_AVAILABLE) return true;
    x = x.cause as typeof x;
  }
  return false;
}

/**
 * Takes one slot, or says which limit refused it.
 *
 * A request already over a limit is refused by a plain read, with no transaction and no
 * lock (T055): under a flood, most requests end there. The rest take the kind's lock,
 * which makes concurrent requests on any server instance count one at a time, and check
 * again under it; the lock is released when the transaction ends. A wait for the lock past
 * LOCK_TIMEOUT_MS is refused as the studio-wide limit, so it fails closed.
 */
export async function takeAccountEvent(
  db: Db,
  event: AccountEvent,
  now: Date = new Date(),
): Promise<AccountEventResult> {
  const full = await firstFull(db, event, now);
  if (full) return full;
  const clientKey = "clientKey" in event ? event.clientKey : null;
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(
        sql.raw(`set local lock_timeout = '${LOCK_TIMEOUT_MS}ms'`),
      );
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`account_events:${event.kind}`}))`,
      );
      // Skips rows another kind's transaction is already pruning, so the two can't deadlock.
      const expired = tx
        .select({ id: accountEvents.id })
        .from(accountEvents)
        .where(lte(accountEvents.createdAt, new Date(now.getTime() - DAY)))
        .for("update", { skipLocked: true });
      await tx.delete(accountEvents).where(inArray(accountEvents.id, expired));

      const refused = await firstFull(tx, event, now);
      if (refused) return refused;
      await tx
        .insert(accountEvents)
        .values({ kind: event.kind, clientKey, createdAt: now });
      return { ok: true } as const;
    }, READ_COMMITTED);
  } catch (e) {
    if (!isLockTimeout(e)) throw e;
    return {
      ok: false,
      scope: "total",
      retryAfterSeconds: Math.ceil(LOCK_TIMEOUT_MS / 1000),
    };
  }
}

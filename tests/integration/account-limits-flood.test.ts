import { sql, type SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import { accountEvents } from "@/lib/server/db/schema";
import {
  LOCK_TIMEOUT_MS,
  takeAccountEvent,
  type AccountEvent,
} from "@/lib/server/account/limits";

/**
 * 019 T055 (review of #40, N2; AC6): a flood of reset requests is kept off the per-kind lock
 * and the connection pool. A request already over a limit is refused by a read with no
 * transaction and no lock; one that could succeed waits for the lock at most
 * LOCK_TIMEOUT_MS, then gives up and gives its connection back. PGlite has one connection,
 * so a real wait is shown by `pnpm account:races` on Postgres; these tests show the
 * behaviour around it.
 */
const T0 = Date.parse("2026-12-14T10:00:00Z");
const key = (n: number) => n.toString(16).padStart(64, "0");
const request = (n: number): AccountEvent => ({
  kind: "reset_request",
  clientKey: key(n),
});

type Watched = {
  db: Db;
  transactions: () => number;
  statements: string[];
};

/** Counts transactions and records their raw statements; `fail` can make one throw. */
function watch(db: Db, fail?: (text: string) => unknown): Watched {
  let transactions = 0;
  const statements: string[] = [];
  const dialect = (
    db as unknown as { dialect: { sqlToQuery: (q: SQL) => { sql: string } } }
  ).dialect;
  const watched = new Proxy(db, {
    get(target, prop) {
      const v = Reflect.get(target, prop);
      if (prop !== "transaction")
        return typeof v === "function" ? v.bind(target) : v;
      return (fn: (tx: unknown) => unknown, config: never) => {
        transactions++;
        return target.transaction(async (tx) => {
          const t = tx as unknown as { execute: (q: SQL) => Promise<unknown> };
          const execute = t.execute.bind(tx);
          t.execute = async (q: SQL) => {
            const text = dialect.sqlToQuery(q).sql;
            statements.push(text);
            const problem = fail?.(text);
            if (problem) throw problem;
            return execute(q);
          };
          return (await fn(tx)) as never;
        }, config);
      };
    },
  }) as Db;
  return { db: watched, transactions: () => transactions, statements };
}

/** The error a driver gives for a lock wait past lock_timeout, wrapped as drizzle wraps it. */
const lockTimeout = () =>
  Object.assign(new Error("Failed query"), {
    cause: Object.assign(new Error("canceling statement due to lock timeout"), {
      code: "55P03",
    }),
  });

const fill = async (n: number, clientKey: (i: number) => string) =>
  (await getDb()).insert(accountEvents).values(
    Array.from({ length: n }, (_, i) => ({
      kind: "reset_request",
      clientKey: clientKey(i),
      createdAt: new Date(T0),
    })),
  );
const rows = async () => (await getDb()).select().from(accountEvents);
const advisoryLocks = async () =>
  (
    (await (
      await getDb()
    ).execute(
      sql`select 1 from pg_locks where locktype = 'advisory'`,
    )) as unknown as { rows: unknown[] }
  ).rows.length;

beforeEach(async () => {
  await (await getDb()).delete(accountEvents);
});

describe("a flood of reset requests", () => {
  it("refuses a client over its own limit without a transaction or the lock", async () => {
    await fill(5, () => key(1));
    const w = watch(await getDb());
    const result = await takeAccountEvent(w.db, request(1), new Date(T0));
    expect(result).toMatchObject({ ok: false, scope: "client" });
    expect(w.transactions()).toBe(0);
    expect(await rows()).toHaveLength(5);
  });

  it("refuses when the studio-wide limit is full without a transaction or the lock", async () => {
    await fill(200, (i) => key(i + 10));
    const w = watch(await getDb());
    const result = await takeAccountEvent(w.db, request(1), new Date(T0));
    expect(result).toMatchObject({ ok: false, scope: "total" });
    expect(w.transactions()).toBe(0);
    expect(await rows()).toHaveLength(200);
  });

  it("checks the client's own limit before the studio-wide one", async () => {
    await fill(200, (i) => key(i + 10));
    await fill(5, () => key(1));
    const w = watch(await getDb());
    expect(
      await takeAccountEvent(w.db, request(1), new Date(T0)),
    ).toMatchObject({ ok: false, scope: "client" });
    expect(w.transactions()).toBe(0);
  });

  it("still takes the lock, and counts, for a request that could succeed", async () => {
    await fill(4, () => key(1));
    const w = watch(await getDb());
    expect(await takeAccountEvent(w.db, request(1), new Date(T0))).toEqual({
      ok: true,
    });
    expect(w.transactions()).toBe(1);
    expect(await rows()).toHaveLength(5);
  });

  it("limits how long it waits for the lock, set before it waits", async () => {
    const w = watch(await getDb());
    await takeAccountEvent(w.db, request(1), new Date(T0));
    const timeout = w.statements.findIndex((s) =>
      /set local lock_timeout = '?\d+ms'?/i.test(s),
    );
    const lock = w.statements.findIndex((s) =>
      s.includes("pg_advisory_xact_lock"),
    );
    expect(timeout).toBeGreaterThanOrEqual(0);
    expect(w.statements[timeout]).toContain(String(LOCK_TIMEOUT_MS));
    expect(lock).toBeGreaterThan(timeout);
  });

  it("gives up a wait past the timeout: refused, nothing written, the connection free", async () => {
    const w = watch(await getDb(), (text) =>
      text.includes("pg_advisory_xact_lock") ? lockTimeout() : null,
    );
    const result = await takeAccountEvent(w.db, request(1), new Date(T0));
    expect(result).toMatchObject({ ok: false, scope: "total" });
    if (!result.ok) expect(result.retryAfterSeconds).toBeGreaterThan(0);
    expect(await rows()).toEqual([]);
    expect(await advisoryLocks()).toBe(0); // the transaction ended
    // and the same database answers the next request normally
    expect(
      await takeAccountEvent(await getDb(), request(1), new Date(T0)),
    ).toEqual({
      ok: true,
    });
  });

  it("still throws any other database error", async () => {
    const w = watch(await getDb(), (text) =>
      text.includes("pg_advisory_xact_lock")
        ? Object.assign(new Error("Failed query"), {
            cause: Object.assign(new Error("connection lost"), {
              code: "08006",
            }),
          })
        : null,
    );
    await expect(
      takeAccountEvent(w.db, request(1), new Date(T0)),
    ).rejects.toThrow();
  });
});

import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import { accountEvents, rateLimit } from "@/lib/server/db/schema";
import {
  takeAccountEvent,
  type AccountEvent,
} from "@/lib/server/account/limits";

/** 019 T006 (FR-009, SC-004, research R5): rolling limits, shared by every instance. */
const T0 = Date.parse("2026-11-29T10:00:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;
const key = (n: number) => n.toString(16).padStart(64, "0");

const take = async (event: AccountEvent, at = 0) =>
  (await takeAccountEvent(await getDb(), event, new Date(T0 + at))).ok;
const rows = async () => (await getDb()).select().from(accountEvents);

beforeEach(async () => {
  await (await getDb()).delete(accountEvents);
});

describe("account limits", () => {
  it.each([
    [{ kind: "reset_request", clientKey: key(1) }, 5, HOUR],
    [{ kind: "reset_failure", clientKey: key(1) }, 20, HOUR],
    [{ kind: "reset_email" }, 3, HOUR],
    [{ kind: "test_email" }, 3, HOUR],
    [{ kind: "change_attempt" }, 5, 15 * MIN],
  ] as [AccountEvent, number, number][])(
    "%o allows its limit, then nothing until the window passes",
    async (event, limit, window) => {
      for (let i = 0; i < limit; i++) expect(await take(event)).toBe(true);
      expect(await take(event)).toBe(false);
      expect(await take(event, window - 1)).toBe(false);
      expect(await rows()).toHaveLength(limit); // refusals add no row
      expect(await take(event, window)).toBe(true);
    },
  );

  it("rolls instead of resetting on the hour", async () => {
    for (let i = 0; i < 3; i++)
      expect(await take({ kind: "reset_email" }, 59 * MIN)).toBe(true);
    expect(await take({ kind: "reset_email" }, 61 * MIN)).toBe(false);
  });

  it("allows 10 reset messages in any 24 hours", async () => {
    for (let i = 0; i < 10; i++)
      expect(await take({ kind: "reset_email" }, i * HOUR)).toBe(true);
    expect(await take({ kind: "reset_email" }, 23 * HOUR)).toBe(false);
    expect(await take({ kind: "reset_email" }, 24 * HOUR)).toBe(true);
  });

  it("caps all clients together", async () => {
    const db = await getDb();
    const fill = (kind: string, n: number) =>
      db.insert(accountEvents).values(
        Array.from({ length: n }, (_, i) => ({
          kind,
          clientKey: key(i + 10),
          createdAt: new Date(T0),
        })),
      );
    await fill("reset_request", 199);
    expect(await take({ kind: "reset_request", clientKey: key(1) })).toBe(true);
    const over = await takeAccountEvent(
      db,
      { kind: "reset_request", clientKey: key(2) },
      new Date(T0),
    );
    expect(over).toMatchObject({ ok: false, scope: "total" });
    await fill("reset_failure", 1000);
    expect(await take({ kind: "reset_failure", clientKey: key(1) })).toBe(
      false,
    );
  });

  it("reports the client's own limit before the total, with a wait", async () => {
    const event: AccountEvent = { kind: "reset_request", clientKey: key(1) };
    for (let i = 0; i < 5; i++) await take(event, i * MIN);
    const result = await takeAccountEvent(
      await getDb(),
      event,
      new Date(T0 + 10 * MIN),
    );
    expect(result).toEqual({
      ok: false,
      scope: "client",
      retryAfterSeconds: 50 * 60,
    });
  });

  it("keeps clients, kinds and sign-in independent", async () => {
    for (let i = 0; i < 5; i++)
      await take({ kind: "reset_request", clientKey: key(1) });
    expect(await take({ kind: "reset_request", clientKey: key(2) })).toBe(true);
    expect(await take({ kind: "test_email" })).toBe(true);
    expect(await take({ kind: "reset_email" })).toBe(true);
    expect(await (await getDb()).select().from(rateLimit)).toEqual([]);
  });

  it("never overshoots when taken concurrently", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => take({ kind: "reset_email" })),
    );
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await rows()).toHaveLength(3);
  });

  // PGlite has one connection, so the test above can't show that the lock is needed. This
  // one shows it is held until the transaction ends; T053 runs the race on Neon.
  it("holds a per-kind lock for the whole transaction", async () => {
    const db = await getDb();
    await db.transaction(async (tx) => {
      const locks = async () =>
        (
          (await tx.execute(
            sql`select objid from pg_locks where locktype = 'advisory'`,
          )) as unknown as { rows: unknown[] }
        ).rows.length;
      await takeAccountEvent(tx as unknown as Db, { kind: "reset_email" });
      expect(await locks()).toBe(1);
      await takeAccountEvent(tx as unknown as Db, { kind: "reset_email" });
      expect(await locks()).toBe(1);
      await takeAccountEvent(tx as unknown as Db, { kind: "test_email" });
      expect(await locks()).toBe(2);
    });
  });

  it("prunes rows of every kind after 24 hours", async () => {
    await take({ kind: "reset_request", clientKey: key(1) });
    await take({ kind: "test_email" }, 24 * HOUR);
    expect((await rows()).map((r) => r.kind)).toEqual(["test_email"]);
  });
});

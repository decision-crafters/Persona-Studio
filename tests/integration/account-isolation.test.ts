import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import { takeAccountEvent } from "@/lib/server/account/limits";
import {
  getOwnerCredential,
  hashNewPassword,
  setOwnerPassword,
} from "@/lib/server/account/password";
import { studio } from "./account-reset-helpers";

/**
 * 019 (AC3, AC6; review of #40, S3): the locks need READ COMMITTED. Under REPEATABLE READ the
 * snapshot is taken before the lock is granted, so a limit counts too few (22 of 30 takes
 * went through instead of 3 on PostgreSQL 14). A database or role setting can change the
 * default, so both transactions state what they need.
 */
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

describe.each(["repeatable read", "serializable"])(
  "with the database's default at %s",
  (setting) => {
    beforeEach(async () => {
      const db = await getDb();
      await db.execute(
        sql.raw(`set default_transaction_isolation = '${setting}'`),
      );
      expect(await level(db)).toBe(setting);
    });
    afterEach(async () => {
      await (
        await getDb()
      ).execute(sql`set default_transaction_isolation = 'read committed'`);
    });

    it("limits count at read committed", async () => {
      const { proxy, levels } = watched(await getDb());
      await takeAccountEvent(proxy, { kind: "test_email" });
      expect(levels).toEqual(["read committed"]);
    });

    it("a password is written at read committed", async () => {
      const s = await studio();
      const { proxy, levels } = watched(s.db);
      await setOwnerPassword(proxy, {
        cred: (await getOwnerCredential(s.db))!,
        newHash: await hashNewPassword("new password two"),
      });
      expect(levels).toEqual(["read committed"]);
    });
  },
);

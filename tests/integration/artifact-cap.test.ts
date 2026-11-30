import { count, eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import { artifacts } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createOwnerMarkdown } from "@/lib/server/artifacts/service";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/**
 * #41: the per-persona artifact cap (011 AR8) is checked and the artifact inserted under one
 * per-persona lock, at READ COMMITTED, so creates made at once can't all pass the count.
 * PGlite has one connection, so the real race is shown on PostgreSQL (see the PR); here
 * the creates still interleave between statements, and the level is checked.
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

describe("artifact cap under concurrent creates (#41)", () => {
  let db: Db;
  let ownerId: string;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("keeps creates made at once within the cap", async () => {
    vi.stubEnv("ARTIFACT_MAX_PER_PERSONA", "2");
    const personaId = (await createPersona(db, ownerId, { name: "Capped" })).id;
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        createOwnerMarkdown(db, ownerId, {
          personaId,
          title: `Note ${i}`,
          content: "A synthetic note.",
        }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(
      results.filter((r) => !r.ok).map((r) => !r.ok && r.error.code),
    ).toEqual(["limit_exceeded", "limit_exceeded", "limit_exceeded"]);
    const [row] = await db
      .select({ n: count() })
      .from(artifacts)
      .where(eq(artifacts.personaId, personaId));
    expect(row.n).toBe(2);
  });

  describe.each(["repeatable read", "serializable"])(
    "with the database's default at %s",
    (setting) => {
      afterEach(async () => {
        await db.execute(
          sql`set default_transaction_isolation = 'read committed'`,
        );
      });

      it("counts and inserts at read committed", async () => {
        const personaId = (await createPersona(db, ownerId, { name: "Level" }))
          .id;
        await db.execute(
          sql.raw(`set default_transaction_isolation = '${setting}'`),
        );
        expect(await level(db)).toBe(setting);
        const { proxy, levels } = watched(db);
        const made = await createOwnerMarkdown(proxy, ownerId, {
          personaId,
          title: "Kept",
          content: "A synthetic note.",
        });
        expect(made.ok).toBe(true);
        expect(levels).toEqual(["read committed"]);
      });
    },
  );
});

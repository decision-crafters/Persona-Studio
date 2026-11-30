import { sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import {
  memoryBlobStore,
  setBlobStoreForTests,
  type BlobStore,
} from "@/lib/server/blob";
import {
  createArtifactTextVersion,
  createOwnerMarkdown,
  deleteArtifact,
} from "@/lib/server/artifacts/service";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/**
 * #42: deleting an artifact locks it before collecting its files, at READ COMMITTED, so a
 * version saved at the same time is either waited for (and its file deleted too) or
 * finds the artifact gone (and its caller removes the file it stored). PGlite has one
 * connection, so the waiting half is shown on PostgreSQL in the PR; here the late save
 * and the isolation levels are checked.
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

describe("deleting an artifact while a version is saved (#42)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  const blob = memoryBlobStore();
  let onPut: ((path: string) => Promise<void>) | null = null;
  const store: BlobStore = {
    ...blob,
    async put(path, body, contentType) {
      await blob.put(path, body, contentType);
      const hook = onPut;
      onPut = null;
      if (hook) await hook(path);
    },
  };
  const filesOf = (artifactId: string) =>
    [...blob.files.keys()].filter((p) => p.includes(`/${artifactId}/`));

  beforeAll(async () => {
    setBlobStoreForTests(store);
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Keeper" })).id;
  });
  afterEach(() => {
    onPut = null;
  });

  async function note() {
    const made = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Note",
      content: "A synthetic note.",
    });
    if (!made.ok) throw new Error("setup");
    return made.data.artifactId;
  }

  it("removes the file of a version stored just before the artifact was deleted", async () => {
    const artifactId = await note();
    expect(filesOf(artifactId)).toHaveLength(1);
    // The delete lands after the new version's file is stored and before its row is.
    onPut = async () => {
      const gone = await deleteArtifact(db, ownerId, {
        artifactId,
        confirm: true,
      });
      expect(gone.ok).toBe(true);
    };
    const late = await createArtifactTextVersion(db, ownerId, {
      artifactId,
      content: "A second synthetic version.",
    });
    expect(!late.ok && late.error.code).toBe("not_found");
    expect(filesOf(artifactId)).toEqual([]);
  });

  describe.each(["repeatable read", "serializable"])(
    "with the database's default at %s",
    (setting) => {
      afterEach(async () => {
        await db.execute(
          sql`set default_transaction_isolation = 'read committed'`,
        );
      });

      it("saves a version at read committed", async () => {
        const artifactId = await note();
        await db.execute(
          sql.raw(`set default_transaction_isolation = '${setting}'`),
        );
        const { proxy, levels } = watched(db);
        const saved = await createArtifactTextVersion(proxy, ownerId, {
          artifactId,
          content: "A second synthetic version.",
        });
        expect(saved.ok).toBe(true);
        expect(levels).toEqual(["read committed"]);
      });

      it("deletes at read committed and removes every file", async () => {
        const artifactId = await note();
        await db.execute(
          sql.raw(`set default_transaction_isolation = '${setting}'`),
        );
        expect(await level(db)).toBe(setting);
        const { proxy, levels } = watched(db);
        const gone = await deleteArtifact(proxy, ownerId, {
          artifactId,
          confirm: true,
        });
        expect(gone.ok).toBe(true);
        expect(levels).toEqual(["read committed"]);
        expect(filesOf(artifactId)).toEqual([]);
      });
    },
  );
});

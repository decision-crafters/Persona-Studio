import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { accountEvents, passwordReset, user } from "@/lib/server/db/schema";
import { seedUser } from "./helpers";

/** 019 T004 (data-model): the database itself allows one link and known event kinds only. */
const hex = (c: string) => c.repeat(64);

async function reset(over: Partial<typeof passwordReset.$inferInsert> = {}) {
  return {
    ownerId: await seedUser(),
    tokenHash: hex("a"),
    passwordFingerprint: hex("b"),
    expiresAt: new Date(Date.now() + 60_000),
    ...over,
  };
}

beforeEach(async () => {
  const db = await getDb();
  await db.delete(passwordReset);
  await db.delete(accountEvents);
});

describe("account recovery tables", () => {
  it("holds at most one reset row", async () => {
    const db = await getDb();
    await db.insert(passwordReset).values(await reset());
    await expect(
      db.insert(passwordReset).values(await reset({ tokenHash: hex("c") })),
    ).rejects.toThrow();
    await expect(
      db
        .insert(passwordReset)
        .values(await reset({ id: "second", tokenHash: hex("c") })),
    ).rejects.toThrow();
  });

  it("deletes the reset row with the user", async () => {
    const db = await getDb();
    const row = await reset();
    await db.insert(passwordReset).values(row);
    await db.delete(user).where(eq(user.id, row.ownerId));
    expect(await db.select().from(passwordReset)).toEqual([]);
  });

  it("refuses unknown kinds and raw client addresses", async () => {
    const db = await getDb();
    await expect(
      db.insert(accountEvents).values({ kind: "other" }),
    ).rejects.toThrow();
    await expect(
      db
        .insert(accountEvents)
        .values({ kind: "reset_request", clientKey: "203.0.113.7" }),
    ).rejects.toThrow();
    await db
      .insert(accountEvents)
      .values({ kind: "reset_request", clientKey: hex("a") });
    expect(await db.select().from(accountEvents)).toHaveLength(1);
  });
});

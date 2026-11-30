import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createAuthForTests } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { account, deployment, session, user } from "@/lib/server/db/schema";
import {
  getOwnerCredential,
  hashNewPassword,
  PasswordConflictError,
  PasswordRuleError,
  setOwnerPassword,
  verifyOwnerPassword,
} from "@/lib/server/account/password";
import { seedUser } from "./helpers";

/** 019 T005 (FR-008, AC9, research R10): the only writer of the owner's password. */
const OLD = "old password one";
const NEW = "new password two";
const email = "owner@example.test";
const env = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
  BETTER_AUTH_URL: "http://localhost:3000",
};

async function setup() {
  const db = await getDb();
  const auth = await createAuthForTests(db, env);
  await auth.api.signUpEmail({ body: { email, password: OLD, name: "Owner" } });
  await auth.api.signInEmail({ body: { email, password: OLD } });
  const cred = (await getOwnerCredential(db))!;
  return { db, auth, cred };
}
const sessions = async () => (await getDb()).select().from(session);
const signsIn = (
  auth: Awaited<ReturnType<typeof setup>>["auth"],
  password: string,
) =>
  auth.api.signInEmail({ body: { email, password } }).then(
    () => true,
    () => false,
  );

beforeEach(async () => {
  const db = await getDb();
  await db.delete(deployment);
  await db.delete(user);
});

describe("owner password", () => {
  it("has no credential before setup", async () => {
    expect(await getOwnerCredential(await getDb())).toBeNull();
  });

  it("verifies the current password", async () => {
    const { cred } = await setup();
    expect(await verifyOwnerPassword(cred, OLD)).toBe(true);
    expect(await verifyOwnerPassword(cred, NEW)).toBe(false);
  });

  it("applies the rules before hashing", async () => {
    await expect(hashNewPassword("short")).rejects.toThrow(PasswordRuleError);
    await expect(hashNewPassword("x".repeat(129))).rejects.toThrow(
      PasswordRuleError,
    );
  });

  it("changes the password and ends every session", async () => {
    const { db, auth, cred } = await setup();
    expect(await sessions()).toHaveLength(2);
    await setOwnerPassword(db, { cred, newHash: await hashNewPassword(NEW) });
    expect(await sessions()).toEqual([]);
    expect(await signsIn(auth, OLD)).toBe(false);
    expect(await signsIn(auth, NEW)).toBe(true);
  });

  it("can keep one session", async () => {
    const { db, cred } = await setup();
    const [keep] = await sessions();
    await setOwnerPassword(db, {
      cred,
      newHash: await hashNewPassword(NEW),
      keepSessionId: keep.id,
    });
    expect((await sessions()).map((s) => s.id)).toEqual([keep.id]);
  });

  it("leaves other accounts and sessions alone", async () => {
    const { db, cred } = await setup();
    const otherId = await seedUser();
    const extra = (providerId: string, userId: string) => ({
      id: randomUUID(),
      accountId: userId,
      providerId,
      userId,
      password: "untouched",
    });
    const others = [
      extra("credential", otherId),
      extra("another-provider", cred.ownerId),
    ];
    await db.insert(account).values(others);
    await db.insert(session).values({
      id: randomUUID(),
      token: randomUUID(),
      userId: otherId,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await setOwnerPassword(db, { cred, newHash: await hashNewPassword(NEW) });
    for (const o of others) {
      const [row] = await db.select().from(account).where(eq(account.id, o.id));
      expect(row.password).toBe("untouched");
    }
    expect((await sessions()).map((s) => s.userId)).toEqual([otherId]);
  });

  it("refuses an account that isn't the owner's", async () => {
    const { db, cred } = await setup();
    const otherId = await seedUser();
    await db.update(deployment).set({ ownerId: otherId });
    await expect(
      setOwnerPassword(db, { cred, newHash: await hashNewPassword(NEW) }),
    ).rejects.toThrow(PasswordConflictError);
    expect(await sessions()).toHaveLength(2);
  });

  it("refuses when the password changed after it was read", async () => {
    const { db, auth, cred } = await setup();
    await setOwnerPassword(db, { cred, newHash: await hashNewPassword(NEW) });
    expect(await signsIn(auth, NEW)).toBe(true);
    await expect(
      setOwnerPassword(db, {
        cred,
        newHash: await hashNewPassword("third password"),
      }),
    ).rejects.toThrow(PasswordConflictError);
    expect(await signsIn(auth, NEW)).toBe(true);
    expect(await sessions()).toHaveLength(2);
  });

  it("lets one of two concurrent changes win", async () => {
    const { db, cred } = await setup();
    const hashes = await Promise.all(
      ["first password", "second password"].map(hashNewPassword),
    );
    const results = await Promise.allSettled(
      hashes.map((newHash) => setOwnerPassword(db, { cred, newHash })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
  });

  it("rolls everything back when ending sessions fails", async () => {
    const { db, auth, cred } = await setup();
    await db.execute(
      sql`create function test_refuse() returns trigger language plpgsql as $$ begin raise exception 'no'; end $$`,
    );
    await db.execute(
      sql`create trigger test_refuse before delete on session for each row execute function test_refuse()`,
    );
    let ran = false;
    try {
      await expect(
        setOwnerPassword(db, {
          cred,
          newHash: await hashNewPassword(NEW),
          within: async (tx) => {
            ran = true;
            await tx.update(user).set({ name: "Changed" });
          },
        }),
      ).rejects.toThrow();
    } finally {
      await db.execute(sql`drop trigger test_refuse on session`);
      await db.execute(sql`drop function test_refuse()`);
    }
    expect(ran).toBe(true);
    expect((await db.select().from(user))[0].name).toBe("Owner");
    expect(await sessions()).toHaveLength(2);
    expect(await signsIn(auth, OLD)).toBe(true);
  });

  it("changes nothing when the step inside the transaction refuses", async () => {
    const { db, auth, cred } = await setup();
    await expect(
      setOwnerPassword(db, {
        cred,
        newHash: await hashNewPassword(NEW),
        within: async () => {
          throw new Error("link already used");
        },
      }),
    ).rejects.toThrow("link already used");
    expect(await sessions()).toHaveLength(2);
    expect(await signsIn(auth, OLD)).toBe(true);
  });
});

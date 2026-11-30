import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  account,
  deployment,
  passwordReset,
  session,
} from "@/lib/server/db/schema";
import {
  getOwnerCredential,
  hashNewPassword,
  setOwnerPassword,
} from "@/lib/server/account/password";
import { seedUser } from "./helpers";
import { NEW, OLD, OWNER, SITE, studio } from "./account-reset-helpers";

/** 019 T028, T030, T031 (FR-004–FR-008, FR-010, SC-002; AC2, AC3, AC5, AC9). */
const MIN = 60_000;
let s: Awaited<ReturnType<typeof studio>>;
beforeEach(async () => {
  s = await studio();
});
const code = async (r: Response) => (await r.json()).error?.code;
const sessions = () => s.db.select().from(session);

async function expectRefused(token: string) {
  const r = await s.submit(token);
  expect(r.status).toBe(400);
  expect(await code(r)).toBe("invalid_link");
  expect(await s.signsIn(NEW)).toBe(false);
}

describe("reset link", () => {
  it("resets the password, ends every session and signs no one in", async () => {
    const token = await s.link();
    expect(await sessions()).toHaveLength(2);
    const r = await s.submit(token);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(r.headers.getSetCookie()).toEqual([]);
    expect(await sessions()).toEqual([]);
    expect(await s.signsIn(OLD)).toBe(false);
    expect(await s.signsIn(NEW)).toBe(true);
  });

  it("is 256 random bits, and only hashes are stored", async () => {
    const a = await s.link();
    const b = await s.link();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(b).not.toBe(a);
    const rows = await s.db.select().from(passwordReset);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(b);
    const [cred] = await s.db.select().from(account);
    expect(JSON.stringify(rows)).not.toContain(cred.password!);
  });

  it("expires after 30 minutes", async () => {
    const token = await s.link();
    s.later(30 * MIN);
    await expectRefused(token);
  });

  it("works just before it expires", async () => {
    const token = await s.link();
    s.later(30 * MIN - 1);
    expect((await s.submit(token)).status).toBe(200);
  });

  it("works once", async () => {
    const token = await s.link();
    await s.submit(token);
    const again = await s.submit(token, "third password");
    expect(await code(again)).toBe("invalid_link");
    expect(await s.signsIn(NEW)).toBe(true);
  });

  it("is replaced by a newer one", async () => {
    const first = await s.link();
    const second = await s.link();
    await expectRefused(first);
    expect((await s.submit(second)).status).toBe(200);
  });

  it("is refused when made up", async () => {
    await s.link();
    await expectRefused("A".repeat(43));
  });

  it("stops working when the password changes in the app", async () => {
    const token = await s.link();
    const cred = (await getOwnerCredential(s.db))!;
    await setOwnerPassword(s.db, {
      cred,
      newHash: await hashNewPassword("changed elsewhere"),
    });
    await expectRefused(token);
  });

  it("stops working when the password changes by SQL", async () => {
    const token = await s.link();
    await s.db.update(account).set({ password: "changed:by-sql" });
    await expectRefused(token);
  });

  it("stops working when the deployment's owner changes", async () => {
    const token = await s.link();
    await s.db.update(deployment).set({ ownerId: await seedUser() });
    await expectRefused(token);
  });

  it("belongs to the owner it was issued to, even if another has the same hash", async () => {
    const token = await s.link();
    const [cred] = await s.db.select().from(account);
    const other = await seedUser();
    await s.db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: other,
      providerId: "credential",
      userId: other,
      password: cred.password,
    });
    await s.db.update(deployment).set({ ownerId: other });
    expect(await code(await s.submit(token))).toBe("invalid_link");
    const rows = await s.db.select().from(account);
    expect(rows.map((r) => r.password)).toEqual([cred.password, cred.password]);
  });

  it("is deleted by the reset that uses it", async () => {
    await s.submit(await s.link());
    expect(await s.db.select().from(passwordReset)).toEqual([]);
  });

  it.each(["short", "x".repeat(129)])(
    "stays usable after the password %j",
    async (bad) => {
      const token = await s.link();
      const r = await s.submit(token, bad);
      expect(r.status).toBe(400);
      expect(await code(r)).toBe("invalid_password");
      expect((await s.submit(token)).status).toBe(200);
    },
  );

  it("gives two simultaneous submissions one success", async () => {
    const token = await s.link();
    const rs = await Promise.all([
      s.submit(token, NEW),
      s.submit(token, "another password"),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it("rolls everything back when a step fails", async () => {
    const token = await s.link();
    await s.db.execute(
      sql`create function test_refuse() returns trigger language plpgsql as $$ begin raise exception 'no'; end $$`,
    );
    await s.db.execute(
      sql`create trigger test_refuse before delete on session for each row execute function test_refuse()`,
    );
    try {
      expect((await s.submit(token)).status).toBe(500);
    } finally {
      await s.db.execute(sql`drop trigger test_refuse on session`);
      await s.db.execute(sql`drop function test_refuse()`);
    }
    expect(await s.signsIn(OLD)).toBe(true);
    expect((await s.submit(token)).status).toBe(200);
  });
});

describe("where the link points (AC5)", () => {
  it.each([
    { host: "evil.test", "x-forwarded-host": "evil.test" },
    { "x-forwarded-proto": "http" },
    { referer: "https://evil.test/" },
  ])("ignores %j", async (headers) => {
    await s.request(OWNER, headers as unknown as Record<string, string>);
    await s.settle();
    expect(s.mail).toHaveLength(1);
    expect(s.mail[0].text.match(/https?:\/\/\S+/g)).toEqual([
      `${SITE}/sign-in/reset#token=${s.tokens()[0]}`,
    ]);
  });

  it("has no return address to abuse", async () => {
    const { handleResetRequest } = await import("@/lib/server/account/reset");
    for (const extra of ["redirectTo", "callbackURL", "to"]) {
      const r = await handleResetRequest(
        s.post("/api/account/reset-request?redirectTo=https://evil.test", {
          email: OWNER,
          [extra]: "https://evil.test",
        }),
        s.deps,
      );
      expect(r.status).toBe(400);
    }
    await s.settle();
    expect(s.mail).toEqual([]);
  });
});

describe("password-changed notice (FR-010)", () => {
  it("follows a reset, with no link", async () => {
    const token = await s.link();
    await s.submit(token);
    await s.settle();
    expect(s.mail.at(-1)).toMatchObject({
      to: OWNER,
      subject: "Your Persona Studio password changed",
    });
    expect(s.mail.at(-1)!.text).not.toMatch(/https?:/);
  });

  it("doesn't follow a refusal", async () => {
    const token = await s.link();
    await s.submit(token, "short");
    await s.submit("A".repeat(43));
    await s.settle();
    expect(s.mail).toHaveLength(1);
  });

  it("can fail without undoing the reset", async () => {
    const token = await s.link();
    s.state.status = 500;
    expect((await s.submit(token)).status).toBe(200);
    await s.settle();
    expect(await s.signsIn(NEW)).toBe(true);
    const [row] = await s.db
      .select()
      .from(account)
      .where(eq(account.providerId, "credential"));
    expect(row.password).toBeTruthy();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

/** 019 T042 (FR-010, FR-018, FR-019, US3; AC9): change the password while signed in. */
const { sendPasswordChanged, work } = vi.hoisted(() => ({
  sendPasswordChanged: vi.fn(),
  work: [] as (() => unknown)[],
}));
vi.mock("@/lib/server/account/email", async (original) => ({
  ...(await original<object>()),
  sendPasswordChanged,
}));
vi.mock("next/server", () => ({ after: (w: () => unknown) => work.push(w) }));
let requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));

import { eq } from "drizzle-orm";
import { changePassword } from "@/lib/server/actions/account";
import {
  account,
  accountEvents,
  passwordReset,
  session,
} from "@/lib/server/db/schema";
import { changeOwnerPassword } from "@/lib/server/account/change";
import { getOwnerCredential } from "@/lib/server/account/password";
import { NEW, OLD, OWNER, studio } from "./account-reset-helpers";
import { seedUser } from "./helpers";

let s: Awaited<ReturnType<typeof studio>>;
let mine: string;
const good = { currentPassword: OLD, newPassword: NEW };

beforeEach(async () => {
  s = await studio(); // two sessions already
  const res = await s.auth.api.signInEmail({
    body: { email: OWNER, password: OLD },
    asResponse: true,
  });
  requestHeaders = new Headers({
    cookie: res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
  mine = (await s.auth.api.getSession({ headers: requestHeaders }))!.session.id;
  sendPasswordChanged.mockReset().mockResolvedValue("sent");
  work.length = 0;
});
const sessionIds = async () =>
  (await s.db.select().from(session)).map((x) => x.id);
const hash = async () =>
  (await s.db.select().from(account).where(eq(account.userId, owner())))[0]
    .password;
let ownerId = "";
const owner = () => ownerId;
beforeEach(async () => {
  ownerId = (await getOwnerCredential(s.db))!.ownerId;
});

async function expectUnchanged(input: unknown, code: string, field?: string) {
  const before = await hash();
  const r = await changePassword(input as never);
  expect(r).toMatchObject({
    ok: false,
    error: { code, ...(field ? { issues: { field } } : {}) },
  });
  expect(await hash()).toBe(before);
  expect(await sessionIds()).toHaveLength(3);
  expect(work).toEqual([]);
  return r;
}

describe("changePassword", () => {
  it("changes the password, keeps this session and ends the others", async () => {
    expect(await sessionIds()).toHaveLength(3);
    expect(await changePassword(good)).toEqual({
      ok: true,
      data: { changed: true },
    });
    expect(await sessionIds()).toEqual([mine]);
    expect(
      await s.auth.api.getSession({ headers: requestHeaders }),
    ).not.toBeNull();
    expect(await s.signsIn(OLD)).toBe(false);
    expect(await s.signsIn(NEW)).toBe(true);
  });

  it("refuses without the owner's session", async () => {
    for (const h of [
      new Headers(),
      new Headers({ cookie: "better-auth.session_token=forged.sig" }),
    ]) {
      requestHeaders = h;
      await expectUnchanged(good, "unauthorized");
    }
  });

  it("refuses a wrong current password", async () => {
    await expectUnchanged(
      { ...good, currentPassword: "not the password" },
      "invalid_input",
      "currentPassword",
    );
  });

  it.each(["short", "x".repeat(129)])(
    "refuses the new password %j",
    async (newPassword) => {
      await expectUnchanged(
        { ...good, newPassword },
        "invalid_input",
        "newPassword",
      );
    },
  );

  it.each([
    undefined,
    {},
    { currentPassword: OLD },
    { ...good, currentPassword: 1 },
    { ...good, userId: "x" },
    { ...good, keepSessionId: "x" },
    { ...good, currentPassword: "x".repeat(2000) },
  ])("refuses malformed input %#", async (input) => {
    await expectUnchanged(input, "invalid_input");
    // Refused before any work: no attempt spent, so nothing was hashed either.
    expect(await s.db.select().from(accountEvents)).toEqual([]);
  });

  it("allows 5 attempts in 15 minutes, then refuses even the right one", async () => {
    for (let i = 0; i < 5; i++)
      await expectUnchanged(
        { ...good, currentPassword: "guess" },
        "invalid_input",
      );
    await expectUnchanged(good, "rate_limited");
  });

  it("doesn't count an attempt that never tried a password", async () => {
    for (let i = 0; i < 8; i++)
      await expectUnchanged({ ...good, newPassword: "short" }, "invalid_input");
    expect(await changePassword(good)).toMatchObject({ ok: true });
  });

  it("never blocks sign-in", async () => {
    for (let i = 0; i < 7; i++)
      await changePassword({ ...good, currentPassword: "guess" });
    expect(await s.signsIn(OLD)).toBe(true);
  });

  it("ends an outstanding reset link", async () => {
    const token = await s.link();
    await changePassword(good);
    const r = await s.submit(token, "third password");
    expect((await r.json()).error.code).toBe("invalid_link");
    expect(await s.signsIn(NEW)).toBe(true);
    expect(await s.db.select().from(passwordReset)).toHaveLength(1);
  });

  it("sends the notice after answering, and works without email", async () => {
    sendPasswordChanged.mockResolvedValue("not_set_up");
    expect(await changePassword(good)).toMatchObject({ ok: true });
    expect(sendPasswordChanged).not.toHaveBeenCalled();
    for (const w of work) await w();
    expect(sendPasswordChanged).toHaveBeenCalledTimes(1);
    expect(sendPasswordChanged.mock.calls[0]).toHaveLength(1);
  });

  it("keeps the change when the notice fails", async () => {
    sendPasswordChanged.mockRejectedValue(new Error(`no ${OWNER}`));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await changePassword(good);
    for (const w of work) await expect(w()).resolves.toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).not.toContain(OWNER);
    log.mockRestore();
    expect(await s.signsIn(NEW)).toBe(true);
  });

  it("never returns or logs a password", async () => {
    const seen: unknown[] = [];
    for (const m of ["log", "warn", "error"] as const)
      vi.spyOn(console, m).mockImplementation((...a) => void seen.push(a));
    seen.push(
      await changePassword({ ...good, currentPassword: "wrong-guess" }),
    );
    seen.push(await changePassword(good));
    vi.restoreAllMocks();
    for (const secret of [OLD, NEW, "wrong-guess"])
      expect(JSON.stringify(seen)).not.toContain(secret);
  });
});

describe("changeOwnerPassword", () => {
  it("lets one of two simultaneous changes win", async () => {
    const rs = await Promise.all(
      [NEW, "another password"].map((newPassword) =>
        changeOwnerPassword(s.db, ownerId, mine, { ...good, newPassword }),
      ),
    );
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    const lost = rs.find((r) => !r.ok)!;
    expect(["conflict", "invalid_input"]).toContain(
      !lost.ok && lost.error.code,
    );
    expect(await sessionIds()).toEqual([mine]);
  });

  it("says so when the password changes between the check and the write", async () => {
    const real = s.db.transaction.bind(s.db);
    let calls = 0;
    const db = new Proxy(s.db, {
      get(target, prop) {
        if (prop !== "transaction") {
          const v = Reflect.get(target, prop);
          return typeof v === "function" ? v.bind(target) : v;
        }
        return async (fn: never) => {
          // 1: the attempt limit. 2: the write.
          if (++calls === 2)
            await s.db.update(account).set({ password: "changed:elsewhere" });
          return real(fn);
        };
      },
    });
    const r = await changeOwnerPassword(db, ownerId, mine, good);
    expect(r).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await hash()).toBe("changed:elsewhere");
    expect(await sessionIds()).toHaveLength(3);
  });

  it("refuses for anyone who isn't the deployment's owner", async () => {
    const before = await hash();
    const r = await changeOwnerPassword(s.db, await seedUser(), mine, good);
    expect(r).toMatchObject({ ok: false });
    expect(await hash()).toBe(before);
    expect(await sessionIds()).toHaveLength(3);
  });
});

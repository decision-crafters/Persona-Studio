import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** 019 T019 (FR-016): the owner's test message. */
const { sendTest, status } = vi.hoisted(() => ({
  sendTest: vi.fn(),
  status: vi.fn(),
}));
vi.mock("@/lib/server/account/email", () => ({ sendTest }));
vi.mock("@/lib/server/account/config", () => ({ accountEmailStatus: status }));
let requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));

import { createAuthForTests } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { accountEvents } from "@/lib/server/db/schema";
import { takeAccountEvent } from "@/lib/server/account/limits";
import {
  getAccountEmailStatus,
  sendTestEmail,
} from "@/lib/server/actions/account";

let cookie = new Headers();
beforeAll(async () => {
  const auth = await createAuthForTests(await getDb(), {
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
    BETTER_AUTH_URL: "http://localhost:3000",
  });
  const res = await auth.api.signUpEmail({
    body: {
      email: "owner@example.test",
      password: "correct horse battery",
      name: "O",
    },
    asResponse: true,
  });
  cookie = new Headers({
    cookie: res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
});
beforeEach(async () => {
  requestHeaders = cookie;
  sendTest.mockReset().mockResolvedValue("sent");
  status.mockReset().mockReturnValue({ setUp: true, sharedSender: true });
  await (await getDb()).delete(accountEvents);
});
const events = async () => (await getDb()).select().from(accountEvents);

describe("test message", () => {
  it("is refused without the owner's session", async () => {
    requestHeaders = new Headers();
    for (const r of [await sendTestEmail(), await getAccountEmailStatus()])
      expect(r).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    expect(sendTest).not.toHaveBeenCalled();
    expect(await events()).toEqual([]);
  });

  it("takes no recipient or text, whatever it is called with", async () => {
    await (sendTestEmail as (...a: unknown[]) => unknown)({
      to: "x@evil.test",
      text: "hi",
    });
    expect(sendTest).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(sendTest.mock.calls[0].slice(1))).toBe("[]");
  });

  it("allows 3 an hour, then says so without sending", async () => {
    for (let i = 0; i < 3; i++)
      expect(await sendTestEmail()).toMatchObject({ ok: true });
    expect(await sendTestEmail()).toMatchObject({
      ok: false,
      error: { code: "rate_limited" },
    });
    expect(sendTest).toHaveBeenCalledTimes(3);
  });

  it("is counted separately from reset messages", async () => {
    const db = await getDb();
    for (let i = 0; i < 3; i++) await sendTestEmail();
    expect(await takeAccountEvent(db, { kind: "reset_email" })).toEqual({
      ok: true,
    });
  });

  it("uses no allowance when email isn't set up", async () => {
    status.mockReturnValue({ setUp: false, sharedSender: false });
    expect(await sendTestEmail()).toMatchObject({
      ok: false,
      error: { code: "provider_not_configured" },
    });
    expect(sendTest).not.toHaveBeenCalled();
    expect(await events()).toEqual([]);
  });

  it.each([
    ["not_set_up", "provider_not_configured"],
    ["sender_refused", "provider_unavailable"],
    ["provider_limit", "provider_unavailable"],
    ["unavailable", "provider_unavailable"],
  ])("reports %s as %s, with a message that helps", async (result, code) => {
    sendTest.mockResolvedValue(result);
    const r = await sendTestEmail();
    expect(r).toMatchObject({ ok: false, error: { code } });
    expect(!r.ok && r.error.message.length).toBeGreaterThan(20);
  });

  it("reports only whether email is set up and which sender is used", async () => {
    expect(await getAccountEmailStatus()).toEqual({
      ok: true,
      data: { setUp: true, sharedSender: true },
    });
  });
});

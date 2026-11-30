import { beforeAll, describe, expect, it } from "vitest";
import { createAuthForTests, type Auth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { session, verification } from "@/lib/server/db/schema";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/password-rules";

/**
 * 019 T008 / AC9 (research R1): the auth library's own password endpoints are off, so a
 * password changes only through lib/server/account/password.ts.
 */
const env = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
  BETTER_AUTH_URL: "http://localhost:3000",
};
const email = "owner@example.test";
const password = "correct horse battery";
let auth: Auth;
let cookie = "";
let n = 0;

const call = (path: string, body?: unknown, withCookie = false) =>
  auth.handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": `203.0.113.${++n}`, // stay clear of the rate limits
        ...(withCookie ? { cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

beforeAll(async () => {
  auth = await createAuthForTests(await getDb(), env);
  const res = await auth.api.signUpEmail({
    body: { email, password, name: "Owner" },
    asResponse: true,
  });
  cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
});

describe("built-in password endpoints", () => {
  it("is tested with a working session", async () => {
    const res = await call("/get-session", undefined, true);
    expect((await res.json()).user.email).toBe(email);
  });

  it.each([
    [
      "/change-password",
      { currentPassword: password, newPassword: "changed it now" },
    ],
    ["/request-password-reset", { email }],
    ["/reset-password", { token: "x", newPassword: "changed it now" }],
    ["/set-password", { newPassword: "changed it now" }],
    ["/verify-password", { password }],
  ])("%s answers 404 with and without a session", async (path, body) => {
    expect((await call(path, body)).status).toBe(404);
    expect((await call(path, body, true)).status).toBe(404);
    expect((await call(`${path}/`, body, true)).status).toBe(404);
  });

  it("issues no reset token", async () => {
    const res = await call("/reset-password/x?callbackURL=/sign-in");
    expect(res.headers.get("location") ?? "").not.toMatch(/[?&]token=/);
    expect(await (await getDb()).select().from(verification)).toEqual([]);
  });

  it("keeps the password and the other auth endpoints working", async () => {
    expect((await call("/sign-in/email", { email, password })).status).toBe(
      200,
    );
    const signUp = await call("/sign-up/email", {
      email: "second@example.test",
      password,
      name: "Second",
    });
    expect(signUp.status).toBe(403);
    const before = (await (await getDb()).select().from(session)).length;
    expect((await call("/sign-out", {}, true)).status).toBe(200);
    expect(await (await getDb()).select().from(session)).toHaveLength(
      before - 1,
    );
  });

  it("uses the shared password rules", () => {
    expect(auth.options.emailAndPassword).toMatchObject({
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
    });
  });
});

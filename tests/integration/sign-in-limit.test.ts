import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createAuthForTests } from "@/lib/server/auth";

/**
 * 009 T045 / threat-model S3 (FR-012): repeated failed sign-ins are limited per client
 * address, and the count lives in the database, so it holds across server instances.
 * Another address is not locked out.
 */
const env = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
  BETTER_AUTH_URL: "http://localhost:3000",
};

function signIn(
  auth: Awaited<ReturnType<typeof createAuthForTests>>,
  ip: string,
  password = "wrong password guess",
) {
  return auth.handler(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ email: "owner@example.test", password }),
    }),
  );
}

describe("sign-in limit (S3)", () => {
  it("limits guesses from one address across two server instances", async () => {
    const db = await getDb();
    const a = await createAuthForTests(db, env);
    await a.api.signUpEmail({
      body: {
        email: "owner@example.test",
        password: "correct horse battery",
        name: "Owner",
      },
    });
    const b = await createAuthForTests(db, env); // a second instance, same database

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await signIn(a, "203.0.113.9")).status);
    for (let i = 0; i < 6; i++)
      statuses.push((await signIn(b, "203.0.113.9")).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);

    // The right password from the limited address is refused too until the window ends…
    expect(
      (await signIn(b, "203.0.113.9", "correct horse battery")).status,
    ).toBe(429);
    // …but the owner signing in from another address is not locked out.
    expect(
      (await signIn(a, "198.51.100.4", "correct horse battery")).status,
    ).toBe(200);
  });
});

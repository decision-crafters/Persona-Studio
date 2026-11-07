import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createAuthForTests } from "@/lib/server/auth";

/**
 * 009 T083 / threat-model S7 (FR-012): over HTTPS the session cookie is Secure, HttpOnly
 * and SameSite=Lax (or stricter), and signing out revokes the session on the server, so
 * a copy of the old cookie no longer works.
 */
const env = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
  BETTER_AUTH_URL: "https://studio.example",
};

describe("session cookie (S7)", () => {
  it("is Secure, HttpOnly and SameSite=Lax, and dies on sign-out", async () => {
    const auth = await createAuthForTests(await getDb(), env);
    const res = await auth.api.signUpEmail({
      body: {
        email: "owner@example.test",
        password: "correct horse battery",
        name: "Owner",
      },
      asResponse: true,
    });
    const setCookies = res.headers.getSetCookie();
    const session = setCookies.find((c) => /session_token=/.test(c));
    expect(session, setCookies.join("\n")).toBeDefined();
    const attrs = session!.split(";").map((a) => a.trim().toLowerCase());
    expect(attrs).toContain("secure");
    expect(attrs).toContain("httponly");
    expect(
      attrs.some((a) => a === "samesite=lax" || a === "samesite=strict"),
    ).toBe(true);

    const cookie = setCookies.map((c) => c.split(";")[0]).join("; ");
    const headers = new Headers({ cookie });
    expect(await auth.api.getSession({ headers })).not.toBeNull();

    const out = await auth.handler(
      new Request("https://studio.example/api/auth/sign-out", {
        method: "POST",
        headers: {
          cookie,
          origin: "https://studio.example",
          "content-type": "application/json",
        },
        body: "{}",
      }),
    );
    expect(out.status).toBe(200);
    // The old cookie, replayed after sign-out, no longer opens a session.
    expect(await auth.api.getSession({ headers })).toBeNull();
  });
});

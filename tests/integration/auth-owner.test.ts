import { beforeAll, describe, expect, test } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  createAuthForTests,
  getDeploymentOwnerId,
  type Auth,
} from "@/lib/server/auth";
import { ownerOr401, withOwner } from "@/lib/server/require-owner";
import { ok } from "@/lib/server/actions/result";

let auth: Auth;
const env = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
  BETTER_AUTH_URL: "http://localhost:3000",
};
const password = "correct horse battery";

function cookieFrom(res: Response): Headers {
  const h = new Headers();
  const raw = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  h.set("cookie", raw);
  return h;
}

beforeAll(async () => {
  auth = await createAuthForTests(await getDb(), env);
});

describe("single owner (T012, FR-029, V1)", () => {
  test("unauthenticated actions and routes are refused before any owner exists", async () => {
    const result = await withOwner(async () => ok("secret"), new Headers());
    expect(result).toEqual({
      ok: false,
      error: { code: "unauthorized", message: expect.any(String) },
    });
    const res = await ownerOr401(
      new Request("http://localhost/api/chat", { method: "POST" }),
    );
    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(401);
  });

  test("the first sign-up becomes the owner and gets a working session", async () => {
    const res = await auth.api.signUpEmail({
      body: { email: "owner@example.test", password, name: "Owner" },
      asResponse: true,
    });
    expect(res.status).toBe(200);
    const ownerId = await getDeploymentOwnerId();
    expect(ownerId).toBeTruthy();
    const result = await withOwner(async (o) => ok(o.ownerId), cookieFrom(res));
    expect(result).toEqual({ ok: true, data: ownerId });
  });

  test("a second sign-up is refused and the owner does not change", async () => {
    const before = await getDeploymentOwnerId();
    const res = await auth.api.signUpEmail({
      body: { email: "second@example.test", password, name: "Second" },
      asResponse: true,
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await getDeploymentOwnerId()).toBe(before);
    const signIn = await auth.api.signInEmail({
      body: { email: "second@example.test", password },
      asResponse: true,
    });
    expect(signIn.status).toBeGreaterThanOrEqual(400);
  });

  test("a garbage session cookie is refused with 401", async () => {
    const h = new Headers({ cookie: "better-auth.session_token=forged" });
    const res = await ownerOr401(
      new Request("http://localhost/api/chat", { method: "POST", headers: h }),
    );
    expect((res as Response).status).toBe(401);
  });
});

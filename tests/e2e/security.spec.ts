import { expect, test } from "@playwright/test";

/**
 * 009 T046 / threat-model S4 (FR-012), against the real server:
 * - every page sends the security headers;
 * - a server-action request from another site's origin is refused by Next.js before the
 *   action is even looked up, while the same request from this origin reaches the lookup
 *   (and fails only because the action id is made up).
 */
const FAKE_ACTION_ID = "7f".repeat(21);

test("pages send the security headers", async ({ request }) => {
  const res = await request.get("/sign-in");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("a server action from another site's origin is refused before lookup", async ({
  request,
  baseURL,
}) => {
  const send = (origin: string) =>
    request.post("/sign-in", {
      headers: {
        "next-action": FAKE_ACTION_ID,
        origin,
        "content-type": "text/plain;charset=UTF-8",
      },
      data: "[]",
      maxRedirects: 0,
    });
  const same = await send(new URL(baseURL!).origin);
  expect(same.headers()["x-nextjs-action-not-found"]).toBe("1");
  const evil = await send("https://evil.example");
  expect(evil.headers()["x-nextjs-action-not-found"]).toBeUndefined();
  expect(evil.status()).toBeGreaterThanOrEqual(400);
  expect(await evil.text()).not.toContain("Server action not found");
});

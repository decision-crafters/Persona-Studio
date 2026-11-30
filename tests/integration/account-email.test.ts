import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createAuthForTests } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { deployment, user } from "@/lib/server/db/schema";
import * as email from "@/lib/server/account/email";
import { SHARED_SENDER } from "@/lib/server/account/config";
import { createPersona } from "@/lib/server/repos/personas";

/** 019 T017 (FR-002, FR-006, FR-007, FR-010, FR-011, FR-013; AC5, AC7, AC8, AC10). */
const KEY = "re_synthetic_key_value";
const OWNER = "owner@example.test";
const TOKEN = "t".repeat(43);
const PLANTED = "PLANTED-CONTENT";
const env = {
  RESEND_API_KEY: KEY,
  BETTER_AUTH_URL: "https://studio.example.com",
};

type Call = { url: string; init: RequestInit; body: Record<string, unknown> };
function sender(reply: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const deps = {
    env,
    reviewed: true,
    resolve: async () => ["93.184.216.34"],
    fetchImpl: (async (input: URL, init: RequestInit) => {
      const call = {
        url: String(input),
        init,
        body: JSON.parse(String(init.body)),
      };
      calls.push(call);
      return reply(call);
    }) as unknown as typeof fetch,
  };
  return { calls, deps };
}
const accepted = () => Response.json({ id: "x" });

const MESSAGES = [
  [
    "reset link",
    async (d: object) => email.sendResetLink(await getDb(), TOKEN, d),
  ],
  [
    "password changed",
    async (d: object) => email.sendPasswordChanged(await getDb(), d),
  ],
  ["test", async (d: object) => email.sendTest(await getDb(), d)],
] as const;

beforeAll(async () => {
  const auth = await createAuthForTests(await getDb(), {
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
    BETTER_AUTH_URL: "http://localhost:3000",
  });
  await auth.api.signUpEmail({
    body: { email: OWNER, password: "correct horse battery", name: PLANTED },
  });
  const db = await getDb();
  const [{ id }] = await db.select().from(user);
  await createPersona(db, id, { name: PLANTED, role: PLANTED } as never);
});
afterEach(() => vi.restoreAllMocks());

describe("account email", () => {
  it("exports the three messages and no general send function", () => {
    expect(
      Object.entries(email)
        .filter(([, v]) => typeof v === "function")
        .map(([k]) => k)
        .sort(),
    ).toEqual(["sendPasswordChanged", "sendResetLink", "sendTest"]);
  });

  it.each(MESSAGES)(
    "%s: one plain-text request, to the stored owner",
    async (_, send) => {
      const { calls, deps } = sender(accepted);
      expect(await send(deps)).toBe("sent");
      expect(calls).toHaveLength(1);
      const { url, init, body } = calls[0];
      expect(url).toBe("https://api.resend.com/emails");
      expect(init.method).toBe("POST");
      expect(init.redirect).toBe("manual");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      const headers = new Headers(init.headers);
      expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
      expect(headers.get("content-type")).toBe("application/json");
      const idempotency = headers.get("idempotency-key")!;
      expect(idempotency).toMatch(/^[0-9a-f-]{36}$/);
      expect(Object.keys(body).sort()).toEqual([
        "from",
        "subject",
        "text",
        "to",
      ]);
      expect(body).toMatchObject({ from: SHARED_SENDER, to: OWNER });
      expect(JSON.stringify(body)).not.toContain(PLANTED);
    },
  );

  it("the reset link: fixed text, token in the fragment only, from the configured address", async () => {
    const { calls, deps } = sender(accepted);
    await email.sendResetLink(await getDb(), TOKEN, deps);
    expect(calls[0].body.subject).toBe("Reset your Persona Studio password");
    const text = String(calls[0].body.text);
    const link = text.match(/https:\/\/\S+/g)!;
    expect(link).toEqual([
      `https://studio.example.com/sign-in/reset#token=${TOKEN}`,
    ]);
    expect(text).toMatch(/30 minutes/);
    expect(text).toMatch(/once/);
    expect(text).toMatch(/didn't ask/);
    expect(
      new Headers(calls[0].init.headers).get("idempotency-key"),
    ).not.toContain(TOKEN);
  });

  it("the other messages have no link and no token", async () => {
    for (const [name, send] of MESSAGES.slice(1)) {
      const { calls, deps } = sender(accepted);
      await send(deps);
      expect(String(calls[0].body.text), name).not.toMatch(/https?:|token/i);
    }
  });

  it("refuses a token that could change the link", async () => {
    const { calls, deps } = sender(accepted);
    for (const bad of ["", "a b", "x&y", "x\nBcc: z", "x".repeat(200)])
      await expect(
        email.sendResetLink(await getDb(), bad, deps),
      ).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it.each([
    [200, "sent"],
    [201, "sent"],
    [202, "sent"],
    [400, "sender_refused"],
    [401, "sender_refused"],
    [403, "sender_refused"],
    [422, "sender_refused"],
    [429, "provider_limit"],
    [500, "unavailable"],
    [503, "unavailable"],
  ])("maps %d to %s, once, without retrying", async (status, result) => {
    const { calls, deps } = sender(() => new Response("{}", { status }));
    expect(await email.sendTest(await getDb(), deps)).toBe(result);
    expect(calls).toHaveLength(1);
  });

  it("refuses a redirect without passing the key on", async () => {
    const { calls, deps } = sender(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://elsewhere.example.com/" },
        }),
    );
    expect(await email.sendTest(await getDb(), deps)).toBe("unavailable");
    expect(calls.map((c) => c.url)).toEqual(["https://api.resend.com/emails"]);
  });

  it("doesn't read the response body, however large", async () => {
    let pulled = 0;
    const { deps } = sender(
      () =>
        new Response(
          new ReadableStream({
            pull(c) {
              pulled++;
              c.enqueue(new Uint8Array(1024));
            },
          }),
        ),
    );
    expect(await email.sendTest(await getDb(), deps)).toBe("sent");
    expect(pulled).toBeLessThan(5);
  });

  it("gives up when the provider doesn't answer", async () => {
    const { deps } = sender(
      (c) =>
        new Promise((_, reject) =>
          c.init.signal!.addEventListener("abort", () =>
            reject(c.init.signal!.reason),
          ),
        ),
    );
    expect(
      await email.sendTest(await getDb(), { ...deps, timeoutMs: 20 }),
    ).toBe("unavailable");
  });

  it("logs a failure without the key, link, address or the provider's words", async () => {
    const logged: string[] = [];
    for (const m of ["log", "info", "warn", "error"] as const)
      vi.spyOn(console, m).mockImplementation(
        (...a) => void logged.push(a.join(" ")),
      );
    const leak = `${KEY} ${TOKEN} ${OWNER} provider-said-this`;
    for (const reply of [
      () => new Response(leak, { status: 403 }),
      () => {
        throw new Error(leak);
      },
    ]) {
      const { deps } = sender(reply as () => Response);
      await email.sendResetLink(await getDb(), TOKEN, deps);
    }
    expect(logged.length).toBeGreaterThan(0);
    for (const secret of [KEY, TOKEN, OWNER, "provider-said-this"])
      expect(logged.join("\n")).not.toContain(secret);
  });

  it.each(MESSAGES)(
    "%s: sends nothing when email isn't allowed, even called directly",
    async (_, send) => {
      const { calls, deps } = sender(accepted);
      for (const over of [
        { reviewed: false },
        { reviewed: undefined },
        { env: {} },
        { env: { ...env, VERCEL: "1", VERCEL_ENV: "preview" } },
        { env: { ...env, BETTER_AUTH_URL: "http://localhost:3000" } },
      ])
        expect(await send({ ...deps, ...over })).toBe("not_set_up");
      expect(calls).toEqual([]);
    },
  );

  it("sends nothing when there is no owner", async () => {
    const db = await getDb();
    const [row] = await db.select().from(deployment);
    await db.update(deployment).set({ ownerId: null });
    try {
      const { calls, deps } = sender(accepted);
      expect(await email.sendTest(db, deps)).toBe("not_set_up");
      expect(calls).toEqual([]);
    } finally {
      await db.update(deployment).set({ ownerId: row.ownerId });
    }
  });
});

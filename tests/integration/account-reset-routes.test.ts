import { beforeEach, describe, expect, it, vi } from "vitest";

/** 019 T029 (FR-001, FR-003, FR-009, SC-003, SC-004; AC1, AC6, AC10; contracts/recovery.md). */
const spies = vi.hoisted(() => ({
  owner: vi.fn(),
  hash: vi.fn(async () => {}),
}));
vi.mock("@/lib/server/account/password", async (original) => {
  const real = await original<typeof import("@/lib/server/account/password")>();
  return {
    ...real,
    getOwnerCredential: (...a: Parameters<typeof real.getOwnerCredential>) => {
      spies.owner();
      return real.getOwnerCredential(...a);
    },
    hashNewPassword: async (p: string) => {
      await spies.hash();
      return real.hashNewPassword(p);
    },
  };
});

import { accountEvents, deployment, rateLimit } from "@/lib/server/db/schema";
import { handleReset, handleResetRequest } from "@/lib/server/account/reset";
import { NEW, OLD, OWNER, SITE, studio } from "./account-reset-helpers";

const MIN = 60_000;
let s: Awaited<ReturnType<typeof studio>>;
beforeEach(async () => {
  s = await studio();
  spies.owner.mockReset();
  spies.hash.mockReset();
});
const ip = (n: number) => ({
  "x-forwarded-for": `198.51.${n >> 8}.${n & 255}`,
});
async function seen(r: Response) {
  return {
    status: r.status,
    headers: Object.fromEntries(r.headers),
    body: await r.text(),
  };
}
const code = async (r: Response) => (await r.json()).error?.code;

describe("POST /api/account/reset-request", () => {
  it("answers the owner's address and any other exactly alike", async () => {
    const mine = await seen(await s.request(OWNER));
    const other = await seen(await s.request("other@example.test"));
    expect(other).toEqual(mine);
    expect(mine.status).toBe(202);
    expect(JSON.parse(mine.body)).toEqual({ ok: true });
    expect(mine.headers["cache-control"]).toBe("no-store");
    expect(mine.headers["set-cookie"]).toBeUndefined();
  });

  it("looks nothing up before answering, and waits for no one", async () => {
    s.deps.send.fetchImpl = (() => new Promise(() => {})) as never;
    for (const email of [OWNER, "other@example.test"]) {
      expect((await s.request(email)).status).toBe(202);
      expect(spies.owner).not.toHaveBeenCalled();
    }
    expect(s.pending).toHaveLength(2);
  });

  it("sends one message for the owner, and none for anyone else", async () => {
    for (const e of ["other@example.test", `x${OWNER}`, `${OWNER}.evil.test`])
      await s.request(e);
    await s.settle();
    expect(s.mail).toEqual([]);
    await s.request(` ${OWNER.toUpperCase()} `);
    await s.settle();
    expect(s.mail.map((m) => m.to)).toEqual([OWNER]);
  });

  it.each([
    ["nothing", {}],
    ["a number", { email: 1 }],
    ["a list", { email: [OWNER] }],
    ["not an address", { email: "owner" }],
    ["a line break", { email: `${OWNER}\nbcc: x@y.test` }],
    ["an extra field", { email: OWNER, to: "x@y.test" }],
    ["too long an address", { email: `${"a".repeat(250)}@example.test` }],
    ["not JSON", "email=owner"],
    ["null", "null"],
  ])("refuses %s as invalid", async (_, body) => {
    const r = await handleResetRequest(
      s.post("/api/account/reset-request", body),
      s.deps,
    );
    expect(r.status).toBe(400);
    expect(await code(r)).toBe("invalid");
    expect(s.pending).toEqual([]);
  });

  it("stops reading an oversized body", async () => {
    let pulled = 0;
    const body = new ReadableStream({
      pull(c) {
        pulled++;
        c.enqueue(new Uint8Array(600).fill(32));
      },
    });
    const r = await handleResetRequest(
      new Request(`${SITE}/api/account/reset-request`, {
        method: "POST",
        body,
        duplex: "half",
      } as RequestInit),
      s.deps,
    );
    expect(r.status).toBe(400);
    expect(pulled).toBeLessThan(8);
  });

  it("refuses another site", async () => {
    for (const h of [
      { origin: "https://evil.test" },
      { "sec-fetch-site": "cross-site" },
      { origin: "null" },
    ])
      expect((await s.request(OWNER, h as never)).status).toBe(403);
    expect(s.pending).toEqual([]);
  });

  it("limits each client, the same for any address", async () => {
    for (const email of [OWNER, "other@example.test"]) {
      s = await studio();
      for (let i = 0; i < 5; i++)
        expect((await s.request(email)).status).toBe(202);
      const r = await s.request(email);
      expect(r.status).toBe(429);
      expect(await code(r)).toBe("rate_limited");
      expect((await s.request(email, ip(9))).status).toBe(202);
    }
  });

  it("sends at most 3 messages an hour, whoever asks, and still answers 202", async () => {
    for (let i = 0; i < 12; i++)
      expect((await s.request(OWNER, ip(i))).status).toBe(202);
    await s.settle();
    expect(s.mail).toHaveLength(3);
  });

  it("keeps the last link working when the message limit refuses another", async () => {
    for (let i = 0; i < 6; i++) await s.request(OWNER, ip(i));
    await s.settle();
    expect((await s.submit(s.tokens().at(-1)!)).status).toBe(200);
  });

  it("sends at most 10 a day", async () => {
    for (let i = 0; i < 23; i++) {
      await s.request(OWNER, ip(i));
      await s.settle();
      s.later(59 * MIN);
    }
    expect(s.mail).toHaveLength(10);
  });

  it("over the total limit, answers 202 and does nothing", async () => {
    await s.db.insert(accountEvents).values(
      Array.from({ length: 200 }, (_, i) => ({
        kind: "reset_request",
        clientKey: i.toString(16).padStart(64, "0"),
        createdAt: s.state.now,
      })),
    );
    expect((await s.request()).status).toBe(202);
    expect(s.pending).toEqual([]);
  });

  it("stores no address", async () => {
    await s.request();
    await s.settle();
    const rows = JSON.stringify(await s.db.select().from(accountEvents));
    expect(rows).not.toContain("203.0.113.5");
    expect(rows).not.toContain(OWNER);
  });

  it("survives a failure after the answer", async () => {
    s.deps.send.fetchImpl = (() => {
      throw new Error("boom");
    }) as never;
    await s.request();
    await expect(s.settle()).resolves.toBeUndefined();
  });

  it("survives a database failure after the answer, and logs no detail", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    await s.request();
    spies.owner.mockImplementationOnce(() => {
      throw new Error(`params: ${OWNER}`);
    });
    await expect(s.settle()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(OWNER);
    warn.mockRestore();
  });

  it("does nothing when there is no owner", async () => {
    await s.db.delete(deployment);
    expect((await s.request()).status).toBe(202);
    await s.settle();
    expect(s.mail).toEqual([]);
  });
});

describe("POST /api/account/reset", () => {
  it("gives every bad link the same answer", async () => {
    const used = await s.link();
    await s.submit(used);
    const old = await s.link();
    const current = await s.link();
    s.later(31 * MIN);
    const answers = [];
    for (const t of [used, old, current, "A".repeat(43), "short"])
      answers.push(await seen(await s.submit(t, "a fine password")));
    for (const a of answers) expect(a).toEqual(answers[0]);
    expect(answers[0].status).toBe(400);
    expect(answers[0].headers["cache-control"]).toBe("no-store");
  });

  it("hashes no password for a bad link", async () => {
    await s.submit("A".repeat(43));
    expect(spies.hash).not.toHaveBeenCalled();
    const token = await s.link();
    await s.submit(token);
    expect(spies.hash).toHaveBeenCalledTimes(1);
  });

  it("refuses a link that is replaced while the new password is being hashed", async () => {
    const token = await s.link();
    spies.hash.mockImplementationOnce(async () => void (await s.link()));
    expect(await code(await s.submit(token))).toBe("invalid_link");
    expect(await s.signsIn(OLD)).toBe(true);
  });

  it("checks the link before the password rules", async () => {
    expect(await code(await s.submit("A".repeat(43), "short"))).toBe(
      "invalid_link",
    );
  });

  it("limits failures, but never a working link", async () => {
    const token = await s.link();
    for (let i = 0; i < 20; i++)
      expect((await s.submit("A".repeat(43))).status).toBe(400);
    expect((await s.submit("A".repeat(43))).status).toBe(429);
    expect((await s.submit(token)).status).toBe(200);
  });

  it.each([
    ["nothing", {}],
    ["no password", { token: "A".repeat(43) }],
    ["a number", { token: "A".repeat(43), password: 1234567890 }],
    ["an extra field", { token: "A".repeat(43), password: NEW, email: OWNER }],
    ["too much", { token: "A".repeat(43), password: "x".repeat(4000) }],
    ["not JSON", "token=x"],
  ])("refuses %s as invalid", async (_, body) => {
    const r = await handleReset(s.post("/api/account/reset", body), s.deps);
    expect(r.status).toBe(400);
    expect(await code(r)).toBe("invalid");
  });

  it("refuses another site", async () => {
    const token = await s.link();
    const r = await s.submit(token, NEW, { origin: "https://evil.test" });
    expect(r.status).toBe(403);
    expect(await s.signsIn(OLD)).toBe(true);
  });
});

describe("availability (FR-001, AC10)", () => {
  it.each([
    ["the gate is off", { reviewed: false }],
    ["there is no key", { env: { BETTER_AUTH_URL: SITE } }],
    [
      "it's a preview",
      {
        env: {
          RESEND_API_KEY: "re_x",
          BETTER_AUTH_URL: SITE,
          VERCEL: "1",
          VERCEL_ENV: "preview",
        },
      },
    ],
    [
      "the site is http",
      { env: { RESEND_API_KEY: "re_x", BETTER_AUTH_URL: "http://localhost" } },
    ],
  ])("both routes answer 404 when %s", async (_, over) => {
    const token = await s.link();
    await s.db.delete(accountEvents);
    Object.assign(s.deps, over);
    expect((await s.request()).status).toBe(404);
    expect((await s.submit(token)).status).toBe(404);
    expect(await s.db.select().from(accountEvents)).toEqual([]);
    expect(await s.signsIn(OLD)).toBe(true);
  });

  it("the routes themselves answer 404 without an email key", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    try {
      const a = await import("@/app/api/account/reset-request/route");
      const b = await import("@/app/api/account/reset/route");
      for (const { POST } of [a, b])
        expect((await POST(s.post("/x", { email: OWNER }))).status).toBe(404);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("sign-in is unaffected (FR-009)", () => {
  it("works when every reset limit is used up", async () => {
    for (let i = 0; i < 8; i++) await s.request();
    for (let i = 0; i < 25; i++) await s.submit("A".repeat(43));
    expect(await s.signsIn(OLD)).toBe(true);
    expect(await s.db.select().from(rateLimit)).toEqual([]);
  });
});

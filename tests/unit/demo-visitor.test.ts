import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { visitorKey } from "@/lib/server/demo/visitor";

/**
 * 016 T004 (research R6, threat row DM5): visitors are recognised by a daily-salted hash of
 * their IP. The raw IP is never kept, keys can't be linked across days, and no cookie is used.
 */
const env = {
  APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  VERCEL: "1",
};
const headers = (ip: string) => new Headers({ "x-forwarded-for": ip });
const day1 = new Date("2026-11-28T10:00:00Z");
const day1Later = new Date("2026-11-28T23:59:00Z");
const day2 = new Date("2026-11-29T00:01:00Z");

describe("visitorKey", () => {
  it("is 64 hex characters and never contains the IP", () => {
    const key = visitorKey(headers("203.0.113.7"), { env, now: day1 });
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("203.0.113.7");
    // Nor an unsalted hash of it, which could be looked up.
    expect(key).not.toBe(
      createHash("sha256").update("203.0.113.7").digest("hex"),
    );
  });

  it("is stable for one IP within a UTC day", () => {
    expect(visitorKey(headers("203.0.113.7"), { env, now: day1 })).toBe(
      visitorKey(headers("203.0.113.7"), { env, now: day1Later }),
    );
  });

  it("changes with the day, and with the IP", () => {
    const a = visitorKey(headers("203.0.113.7"), { env, now: day1 });
    expect(visitorKey(headers("203.0.113.7"), { env, now: day2 })).not.toBe(a);
    expect(visitorKey(headers("203.0.113.8"), { env, now: day1 })).not.toBe(a);
  });

  it("uses the first X-Forwarded-For entry on Vercel", () => {
    expect(
      visitorKey(headers("203.0.113.7, 10.0.0.1"), { env, now: day1 }),
    ).toBe(visitorKey(headers("203.0.113.7"), { env, now: day1 }));
  });

  it("depends on the deployment's key", () => {
    const other = {
      ...env,
      APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    };
    expect(
      visitorKey(headers("203.0.113.7"), { env: other, now: day1 }),
    ).not.toBe(visitorKey(headers("203.0.113.7"), { env, now: day1 }));
  });

  it("shares one 'untrusted' key when the forwarded address can't be trusted", () => {
    const selfHost = { APP_ENCRYPTION_KEY: env.APP_ENCRYPTION_KEY };
    expect(
      visitorKey(headers("203.0.113.7"), { env: selfHost, now: day1 }),
    ).toBe("untrusted");
    expect(
      visitorKey(headers("203.0.113.7"), {
        env: { ...selfHost, DEMO_TRUST_FORWARDED_FOR: "1" },
        now: day1,
      }),
    ).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is 'untrusted' when there is no address at all", () => {
    expect(visitorKey(new Headers(), { env, now: day1 })).toBe("untrusted");
    expect(visitorKey(headers("  "), { env, now: day1 })).toBe("untrusted");
  });
});

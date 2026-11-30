import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { accountClientKey } from "@/lib/server/account/client-key";
import { visitorKey } from "@/lib/server/demo/visitor";

/** 019 T007 (research R5): limits are per client, without storing anyone's address. */
const APP_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const vercel = { APP_ENCRYPTION_KEY, VERCEL: "1" };
const headers = (ip: string) => new Headers({ "x-forwarded-for": ip });

describe("accountClientKey", () => {
  it("is a hash that doesn't contain the address", () => {
    const key = accountClientKey(headers("203.0.113.7"), vercel);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("203.0.113.7");
  });

  it("separates clients and uses the first forwarded entry", () => {
    const key = accountClientKey(headers("203.0.113.7"), vercel);
    expect(accountClientKey(headers("203.0.113.7, 10.0.0.1"), vercel)).toBe(
      key,
    );
    expect(accountClientKey(headers("203.0.113.8"), vercel)).not.toBe(key);
  });

  it("depends on the deployment's key and can't be matched to demo visitors", () => {
    const h = headers("203.0.113.7");
    const other = {
      ...vercel,
      APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    };
    expect(accountClientKey(h, other)).not.toBe(accountClientKey(h, vercel));
    expect(accountClientKey(h, vercel)).not.toBe(
      visitorKey(h, { env: vercel }),
    );
  });

  it("trusts the header off Vercel only with the account opt-in", () => {
    const a = headers("203.0.113.7");
    const b = headers("203.0.113.8");
    const off = { APP_ENCRYPTION_KEY };
    expect(accountClientKey(a, off)).toBe(accountClientKey(b, off));
    const demoOnly = { APP_ENCRYPTION_KEY, DEMO_TRUST_FORWARDED_FOR: "1" };
    expect(accountClientKey(a, demoOnly)).toBe(accountClientKey(b, demoOnly));
    const on = { APP_ENCRYPTION_KEY, ACCOUNT_TRUST_FORWARDED_FOR: "1" };
    expect(accountClientKey(a, on)).not.toBe(accountClientKey(b, on));
    expect(accountClientKey(new Headers(), vercel)).toBe("untrusted");
  });
});

import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  MAX_TOKEN_LENGTH,
  signApproval,
  verifyApproval,
} from "@/lib/server/demo/approval-token";

/**
 * 016 T023 (research R4, threat row DM4): the visitor's approval travels as a signed,
 * short-lived token, so the server stores nothing. It is bound to the tool, the query,
 * the visitor and an expiry of 10 minutes.
 */
const env = { APP_ENCRYPTION_KEY: randomBytes(32).toString("base64") };
const now = new Date("2026-11-28T10:00:00Z");
const visitor = "a".repeat(64);
const query = "How do I create a storage account in Azure?";
const sign = () => signApproval({ query, visitor, now, env });

describe("approval tokens", () => {
  it("verifies for the same visitor within 10 minutes, and gives back the query", () => {
    const token = sign();
    expect(token.length).toBeLessThanOrEqual(MAX_TOKEN_LENGTH);
    expect(
      verifyApproval(token, {
        visitor,
        now: new Date(now.getTime() + 9 * 60_000),
        env,
      }),
    ).toEqual({ ok: true, query });
  });

  it("doesn't show the visitor key", () => {
    expect(
      Buffer.from(sign().split(".")[0], "base64url").toString(),
    ).not.toContain(visitor);
  });

  it("expires after 10 minutes", () => {
    expect(
      verifyApproval(sign(), {
        visitor,
        now: new Date(now.getTime() + 10 * 60_000 + 1),
        env,
      }),
    ).toEqual({ ok: false });
  });

  it("is refused for another visitor", () => {
    expect(
      verifyApproval(sign(), { visitor: "b".repeat(64), now, env }),
    ).toEqual({
      ok: false,
    });
  });

  it("is refused when the payload is changed", () => {
    const [payload, mac] = sign().split(".");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    for (const changed of [
      { ...data, q: "something else" },
      { ...data, t: "microsoft_docs_fetch" },
      { ...data, e: data.e + 3_600_000 },
    ]) {
      const forged = `${Buffer.from(JSON.stringify(changed)).toString("base64url")}.${mac}`;
      expect(verifyApproval(forged, { visitor, now, env })).toEqual({
        ok: false,
      });
    }
  });

  it("is refused when signed with another deployment's key", () => {
    const other = signApproval({
      query,
      visitor,
      now,
      env: { APP_ENCRYPTION_KEY: randomBytes(32).toString("base64") },
    });
    expect(verifyApproval(other, { visitor, now, env })).toEqual({ ok: false });
  });

  it.each(["", "nodot", "a.b.c", "!!!.???", "x".repeat(MAX_TOKEN_LENGTH + 1)])(
    "rejects a malformed token %#",
    (token) => {
      expect(verifyApproval(token, { visitor, now, env })).toEqual({
        ok: false,
      });
    },
  );
});

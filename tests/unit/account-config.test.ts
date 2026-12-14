import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_RECOVERY_REVIEWED,
  accountEmail,
  accountEmailStatus,
  SHARED_SENDER,
} from "@/lib/server/account/config";

/** 019 T016 (research R8, FR-006, FR-014, FR-017; AC10): when the studio may send email. */
const on = {
  RESEND_API_KEY: "re_test",
  BETTER_AUTH_URL: "https://studio.example.com",
};

describe("accountEmail", () => {
  it("is on only with the owner's review and T055 recorded as done", () => {
    const record = readFileSync(
      "specs/019-owner-account-recovery/checklists/release-check.md",
      "utf8",
    );
    const row = (task: string) =>
      record.split("\n").find((l) => l.startsWith(`| ${task} `)) ?? "";
    const recorded =
      /\*\*Done\*\*.*github\.com\/decision-crafters\/Persona-Studio\/pull\/40#issuecomment-7708320293/.test(
        row("T054"),
      ) && /\*\*Done\*\*/.test(row("T055"));
    expect(ACCOUNT_RECOVERY_REVIEWED).toBe(recorded);
    expect(ACCOUNT_RECOVERY_REVIEWED).toBe(true);
  });

  it("follows the code's gate, never the environment", () => {
    expect(accountEmailStatus(on)).toEqual({
      setUp: true,
      sharedSender: true,
    });
    expect(accountEmail(on, false)).toBeNull();
    expect(
      accountEmail({ ...on, ACCOUNT_RECOVERY_REVIEWED: "false" }),
    ).not.toBeNull();
  });

  it("is on when everything is in place", () => {
    expect(accountEmail(on, true)).toEqual({
      apiKey: "re_test",
      from: SHARED_SENDER,
      sharedSender: true,
      siteOrigin: "https://studio.example.com",
    });
  });

  it.each([
    ["no key", { RESEND_API_KEY: undefined }],
    ["a blank key", { RESEND_API_KEY: "  " }],
    ["no site address", { BETTER_AUTH_URL: undefined }],
    ["an address that isn't a URL", { BETTER_AUTH_URL: "studio" }],
    ["http", { BETTER_AUTH_URL: "http://studio.example.com" }],
    ["http on localhost", { BETTER_AUTH_URL: "http://localhost:3000" }],
    ["http on 127.0.0.1", { BETTER_AUTH_URL: "http://127.0.0.1:3000" }],
    ["http on [::1]", { BETTER_AUTH_URL: "http://[::1]:3000" }],
    [
      "credentials in the address",
      { BETTER_AUTH_URL: "https://u:p@x.example" },
    ],
    ["a preview", { VERCEL: "1", VERCEL_ENV: "preview" }],
    ["a preview, by VERCEL_ENV alone", { VERCEL_ENV: "preview" }],
    ["Vercel development", { VERCEL: "1", VERCEL_ENV: "development" }],
    ["a custom Vercel environment", { VERCEL: "1", VERCEL_ENV: "staging" }],
    ["Vercel with no environment", { VERCEL: "1" }],
    [
      "a sender with a line break",
      { ACCOUNT_EMAIL_FROM: "a@x.example\nBcc: b" },
    ],
  ])("is off with %s", (_, over) => {
    for (const NODE_ENV of ["development", "production"])
      expect(accountEmail({ ...on, NODE_ENV, ...over }, true)).toBeNull();
  });

  it("uses Vercel's production address only in production", () => {
    const env = {
      RESEND_API_KEY: "re_test",
      VERCEL: "1",
      VERCEL_URL: "deployment.example.app",
    };
    expect(accountEmail({ ...env, VERCEL_ENV: "production" }, true)).toBeNull();
    expect(
      accountEmail(
        {
          ...env,
          VERCEL_ENV: "production",
          VERCEL_PROJECT_PRODUCTION_URL: "studio.example.app",
        },
        true,
      )?.siteOrigin,
    ).toBe("https://studio.example.app");
  });

  it("uses a configured sender, and never reports the key", () => {
    const env = { ...on, ACCOUNT_EMAIL_FROM: "Studio <hi@mail.example.com>" };
    expect(accountEmail(env, true)).toMatchObject({
      from: "Studio <hi@mail.example.com>",
      sharedSender: false,
    });
    expect(accountEmailStatus(env, true)).toEqual({
      setUp: true,
      sharedSender: false,
    });
  });
});

import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import { startOAuthSignIn } from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { addOAuthSource } from "./oauth-helpers";

/** 010 threat-model T11: sign-in starts are limited to 10 per hour per owner. */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("sign-in rate limit (T11)", () => {
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  beforeAll(async () => {
    delete process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR;
    fake = await startFakeMcpServer({ oauth: {} });
  });
  afterAll(() => fake.close());

  it("the 11th start in an hour is refused, before any request to the provider", async () => {
    const db = await getDb();
    const ownerId = await seedUser();
    const personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    const id = await addOAuthSource(db, ownerId, personaId, fake.url);
    for (let i = 0; i < 10; i++) {
      const r = await startOAuthSignIn(db, ownerId, "s", { toolSourceId: id });
      expect(r.ok).toBe(true);
    }
    const registrations = fake.oauth.clients.size;
    const requests = fake.requests.length;
    const r = await startOAuthSignIn(db, ownerId, "s", { toolSourceId: id });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("rate_limited");
    expect(fake.requests.length).toBe(requests);
    expect(fake.oauth.clients.size).toBe(registrations);
  });
});

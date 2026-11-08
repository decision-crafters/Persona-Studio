import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthConnections } from "@/lib/server/db/schema";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { createPersona } from "@/lib/server/repos/personas";
import {
  completeOAuthSignIn,
  listToolSourcesWithTools,
  removeToolSource,
  setToolPermission,
  startOAuthSignIn,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { completeConsent, seedUser } from "./helpers";
import { approve, askForTool } from "./oauth-chat-helpers";
import { addOAuthSource, connectedSource } from "./oauth-helpers";

/**
 * 010 FR-014, SC-003; threat-model T5 (009 K2, K4, K5, K7, I3): no access token, refresh
 * token, client secret, authorization code, code verifier or state appears in action
 * results, Tools tab data, logs, error messages or model prompts. The fake provider is
 * careless: its error responses echo every secret it received.
 *
 * End-to-end check. With `@ai-sdk/mcp` 2.0.82 the provider's error body doesn't reach
 * the error message at all (the library reports "[object Response]"), so this sweep
 * passes even without our log redaction; it would catch a future version that surfaces
 * the body. The redaction itself is tested, with a removal check, in
 * `tests/unit/log.test.ts` ("010 T5").
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

describe("OAuth secrets never leave the server (T5)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const model = createObedientMockModel();
  const logs: string[] = [];
  const outputs: string[] = [];
  const states: string[] = [];

  beforeAll(async () => {
    for (const level of ["error", "warn", "log", "info"] as const)
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      });
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ oauth: { echoSecretsOnError: true } });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await fake.close();
  });

  const record = (v: unknown) => {
    outputs.push(JSON.stringify(v));
    return v;
  };

  it("a failed code exchange (the provider echoes the code, verifier and secret)", async () => {
    const id = await addOAuthSource(db, ownerId, personaId, fake.url);
    record(await testToolSource(db, ownerId, { id }));
    // The redirect result carries the sign-in address, which must contain the state
    // (the browser takes it to the provider and back); it holds no other secret.
    const start = (await startOAuthSignIn(db, ownerId, "s", {
      toolSourceId: id,
    })) as { ok: true; data: { kind: string; url: string } };
    const back = await completeConsent(start.data.url);
    states.push(back.state!);
    fake.options.oauth!.tokenStatus = 400;
    try {
      const r = record(await completeOAuthSignIn(db, ownerId, "s", back));
      expect(r).toMatchObject({ outcome: "failed" });
    } finally {
      fake.options.oauth!.tokenStatus = undefined;
    }
  });

  it("a connected source used in chat, then a failed renewal (the provider echoes the refresh token)", async () => {
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    const id = await connectedSource(db, ownerId, personaId, fake.url);
    const src = (await listToolSourcesWithTools(db, ownerId, personaId)).find(
      (s) => s.id === id,
    )!;
    record(src);
    await setToolPermission(db, ownerId, {
      toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
      permission: "approval",
    });
    const { conversationId, card, chunks } = await askForTool(
      db,
      ownerId,
      personaId,
      model,
    );
    record(chunks);
    record(
      await approve(
        db,
        ownerId,
        personaId,
        model,
        conversationId,
        card!.approvalId,
      ),
    );
    fake.revokeAllRefreshTokens();
    await db
      .update(oauthConnections)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(oauthConnections.ownerId, ownerId));
    record(await testToolSource(db, ownerId, { id }));
    record(await askForTool(db, ownerId, personaId, model));
  });

  it("a failed revocation (the provider echoes the tokens)", async () => {
    await db
      .delete(oauthConnections)
      .where(eq(oauthConnections.ownerId, ownerId));
    const id = await connectedSource(db, ownerId, personaId, fake.url);
    fake.options.oauth!.revokeStatus = 500;
    try {
      const r = record(await removeToolSource(db, ownerId, { id }));
      expect(r).toMatchObject({ ok: true, data: { revoked: "failed" } });
    } finally {
      fake.options.oauth!.revokeStatus = undefined;
    }
    record(await listToolSourcesWithTools(db, ownerId, personaId));
  });

  it("none of the secrets appear anywhere outside the server", () => {
    const canaries = [...fake.oauth.secrets, ...states].filter(
      (s) => s.length >= 8,
    );
    expect(canaries.length).toBeGreaterThan(5);
    // The failures were logged (scope "oauth"), without the secrets.
    expect(logs.join("\n")).toMatch(/oauth/);
    const prompts = JSON.stringify(model.seen);
    for (const secret of canaries) {
      for (const log of logs) expect(log).not.toContain(secret);
      for (const out of outputs) expect(out).not.toContain(secret);
      expect(prompts).not.toContain(secret);
    }
  });
});

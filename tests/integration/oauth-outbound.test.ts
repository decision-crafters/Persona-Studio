import { auth } from "@ai-sdk/mcp";
import { afterEach, describe, expect, it } from "vitest";
import { oauthFetchOptions } from "@/lib/server/mcp/oauth/outbound";
import { startFakeMcpServer, type FakeOAuthOptions } from "../fake-mcp/server";
import { completeConsent } from "./helpers";
import { memoryProvider } from "./oauth-test-provider";

/**
 * 010 FR-015, SC-005, threat-model T4: every OAuth request the server makes
 * (protected-resource and authorization-server metadata, registration, token) goes
 * through the 009 guarded fetch: no private addresses, no redirects followed.
 *
 * Production-like env with the test-only loopback opt-in, so the fake server on
 * 127.0.0.1 is reachable but every other private address is refused (009 O6).
 * `fetchImpl` records each URL that passed the address check.
 */
const PROD_ENV = {
  NODE_ENV: "production",
  ALLOW_LOOPBACK_TOOL_SOURCES: "1",
};
const REDIRECT = "http://localhost:3000/api/tools/oauth/callback";

let fake: Awaited<ReturnType<typeof startFakeMcpServer>> | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

function guarded(resolve?: (host: string) => Promise<string[]>) {
  const sent: string[] = [];
  const opts = oauthFetchOptions({
    env: PROD_ENV,
    resolve,
    fetchImpl: (input, init) => {
      sent.push(
        typeof input === "string" || input instanceof URL
          ? String(input)
          : input.url,
      );
      return fetch(input, init);
    },
  });
  return { opts, sent };
}

async function start(oauth: FakeOAuthOptions) {
  fake = await startFakeMcpServer({ oauth });
  return fake;
}

describe("OAuth requests use the guarded outbound path (T4)", () => {
  it("the happy path works through the guard (baseline)", async () => {
    const f = await start({});
    const { opts, sent } = guarded();
    const { provider, store } = memoryProvider({
      redirectUrl: REDIRECT,
      validateAuthorizationServerURL: opts.validateAuthorizationServerURL,
    });
    await expect(
      auth(provider, { serverUrl: f.url, fetchFn: opts.fetchFn }),
    ).resolves.toBe("REDIRECT");
    expect(store.authorizationUrl?.origin).toBe(f.origin);
    expect(sent.some((u) => u.includes("/as/register"))).toBe(true);
  });

  it.each([
    ["a private address", "http://10.0.0.1/as"],
    ["the cloud metadata address", "http://169.254.169.254/as"],
    ["an IPv6 loopback in production", "https://[::1]/as"],
  ])(
    "refuses resource metadata naming %s, sending nothing there",
    async (_n, issuer) => {
      const f = await start({ authorizationServers: [issuer] });
      const { opts, sent } = guarded();
      const { provider } = memoryProvider({
        redirectUrl: REDIRECT,
        validateAuthorizationServerURL: opts.validateAuthorizationServerURL,
      });
      await expect(
        auth(provider, { serverUrl: f.url, fetchFn: opts.fetchFn }),
      ).rejects.toThrow();
      const host = new URL(issuer).host;
      expect(sent.filter((u) => new URL(u).host === host)).toEqual([]);
    },
  );

  it("refuses an issuer whose host resolves to a private address (checked by DNS, not by name)", async () => {
    const f = await start({
      authorizationServers: ["https://auth.example.test/"],
    });
    const resolve = async (host: string) =>
      host === "auth.example.test" ? ["10.1.2.3"] : ["127.0.0.1"];
    const { opts, sent } = guarded(resolve);
    const { provider } = memoryProvider({
      redirectUrl: REDIRECT,
      validateAuthorizationServerURL: opts.validateAuthorizationServerURL,
    });
    await expect(
      auth(provider, { serverUrl: f.url, fetchFn: opts.fetchFn }),
    ).rejects.toThrow();
    expect(sent.filter((u) => u.includes("auth.example.test"))).toEqual([]);
  });

  it.each(["resource-metadata", "as-metadata", "register"] as const)(
    "never follows a redirect on %s",
    async (endpoint) => {
      const f = await start({ redirectOn: [endpoint] });
      const { opts, sent } = guarded();
      const { provider, store } = memoryProvider({
        redirectUrl: REDIRECT,
        validateAuthorizationServerURL: opts.validateAuthorizationServerURL,
      });
      await auth(provider, { serverUrl: f.url, fetchFn: opts.fetchFn }).catch(
        () => {},
      );
      expect(sent.filter((u) => u.includes("169.254.169.254"))).toEqual([]);
      if (endpoint !== "resource-metadata")
        expect(store.authorizationUrl).toBeUndefined();
    },
  );

  it("never follows a redirect on the token endpoint", async () => {
    const f = await start({ redirectOn: ["token"] });
    const { opts, sent } = guarded();
    const { provider, store } = memoryProvider({
      redirectUrl: REDIRECT,
      validateAuthorizationServerURL: opts.validateAuthorizationServerURL,
    });
    await auth(provider, { serverUrl: f.url, fetchFn: opts.fetchFn });
    const back = await completeConsent(store.authorizationUrl!);
    await expect(
      auth(provider, {
        serverUrl: f.url,
        authorizationCode: back.code!,
        callbackState: back.state!,
        callbackIssuer: back.iss!,
        fetchFn: opts.fetchFn,
      }),
    ).rejects.toThrow();
    expect(sent.filter((u) => u.includes("169.254.169.254"))).toEqual([]);
    expect(store.tokens).toBeUndefined();
  });
});

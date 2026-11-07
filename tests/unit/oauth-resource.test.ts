import { describe, expect, it } from "vitest";
import {
  appOrigin,
  authBaseUrl,
  redirectUri,
} from "@/lib/server/mcp/oauth/app-origin";
import {
  assertIssuerListed,
  canonicalResource,
  checkAuthorizationUrl,
  OAuthRefusedError,
} from "@/lib/server/mcp/oauth/resource";

/**
 * 010 FR-002, FR-006, research R4, R7; threat-model T3 (authorization-server confusion)
 * and T9 (redirect URI from a spoofed Host header).
 */
describe("canonical resource URL (research R8)", () => {
  it("drops the query, fragment and trailing slash, keeps the path", () => {
    expect(canonicalResource("https://mcp.example.com/mcp/?x=1#y")).toBe(
      "https://mcp.example.com/mcp",
    );
    expect(canonicalResource("https://mcp.example.com/")).toBe(
      "https://mcp.example.com/",
    );
  });

  it("uses the metadata's resource when it covers the source URL", () => {
    expect(
      canonicalResource("https://mcp.example.com/v1/mcp", {
        resource: "https://mcp.example.com/v1",
      }),
    ).toBe("https://mcp.example.com/v1");
  });

  it("refuses a metadata resource on another origin or path", () => {
    expect(() =>
      canonicalResource("https://mcp.example.com/mcp", {
        resource: "https://evil.example.net/mcp",
      }),
    ).toThrow(OAuthRefusedError);
    expect(() =>
      canonicalResource("https://mcp.example.com/mcp", {
        resource: "https://mcp.example.com/other",
      }),
    ).toThrow(OAuthRefusedError);
  });
});

describe("authorization server must be listed (T3)", () => {
  const metadata = { authorization_servers: ["https://auth.example.com/"] };

  it("accepts a listed issuer, ignoring a trailing slash", () => {
    expect(() =>
      assertIssuerListed("https://auth.example.com", metadata),
    ).not.toThrow();
  });

  it("refuses an issuer the resource metadata doesn't list", () => {
    expect(() =>
      assertIssuerListed("https://accounts.big-provider.example", metadata),
    ).toThrow(OAuthRefusedError);
    expect(() =>
      assertIssuerListed("https://auth.example.com", undefined),
    ).toThrow(OAuthRefusedError);
  });
});

describe("authorization URL check (contracts/oauth-flow.md)", () => {
  const redirect = "https://studio.example.com/api/tools/oauth/callback";
  const base = {
    issuer: "https://auth.example.com",
    authorizationEndpoint: "https://login.example.com/authorize",
    redirectUri: redirect,
    allowLoopbackHttp: false,
  };
  const good = () => {
    const u = new URL("https://login.example.com/authorize");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("code_challenge", "abc");
    u.searchParams.set("code_challenge_method", "S256");
    u.searchParams.set("state", "s");
    u.searchParams.set("resource", "https://mcp.example.com/mcp");
    u.searchParams.set("redirect_uri", redirect);
    return u;
  };

  it("accepts a complete request on the listed host", () => {
    expect(checkAuthorizationUrl(good().href, base).host).toBe(
      "login.example.com",
    );
  });

  it.each([
    ["plain http", (u: URL) => (u.protocol = "http:")],
    ["another host", (u: URL) => (u.host = "evil.example.net")],
    [
      "no S256",
      (u: URL) => u.searchParams.set("code_challenge_method", "plain"),
    ],
    ["no state", (u: URL) => u.searchParams.delete("state")],
    ["no resource", (u: URL) => u.searchParams.delete("resource")],
    [
      "another redirect_uri",
      (u: URL) =>
        u.searchParams.set("redirect_uri", "https://evil.example.net/cb"),
    ],
  ])("refuses %s", (_name, mutate) => {
    const u = good();
    mutate(u);
    expect(() => checkAuthorizationUrl(u.href, base)).toThrow(
      OAuthRefusedError,
    );
  });

  it("allows loopback http only when told to", () => {
    const u = good();
    u.protocol = "http:";
    u.host = "127.0.0.1:4010";
    const loop = {
      ...base,
      issuer: "http://127.0.0.1:4010/as",
      authorizationEndpoint: undefined,
    };
    expect(() => checkAuthorizationUrl(u.href, loop)).toThrow(
      OAuthRefusedError,
    );
    expect(() =>
      checkAuthorizationUrl(u.href, { ...loop, allowLoopbackHttp: true }),
    ).not.toThrow();
  });
});

describe("redirect URI from configuration only (T9)", () => {
  it("uses BETTER_AUTH_URL, never a request host", () => {
    expect(
      redirectUri({ BETTER_AUTH_URL: "https://studio.example.com/app" }),
    ).toBe("https://studio.example.com/api/tools/oauth/callback");
  });

  it("falls back to the production URL, then the deployment URL", () => {
    expect(
      appOrigin({
        VERCEL_PROJECT_PRODUCTION_URL: "studio.example.com",
        VERCEL_URL: "preview-123.example.app",
        NODE_ENV: "production",
      }),
    ).toBe("https://studio.example.com");
    expect(
      appOrigin({
        VERCEL_URL: "preview-123.example.app",
        NODE_ENV: "production",
      }),
    ).toBe("https://preview-123.example.app");
  });

  it("refuses to guess in production with no address configured", () => {
    expect(() => appOrigin({ NODE_ENV: "production" })).toThrow();
    expect(appOrigin({ NODE_ENV: "development" })).toBe(
      "http://localhost:3000",
    );
  });

  it("keeps Better Auth's base URL unchanged", () => {
    expect(authBaseUrl({ VERCEL_URL: "preview-123.example.app" })).toBe(
      undefined,
    );
    expect(
      authBaseUrl({ VERCEL_PROJECT_PRODUCTION_URL: "studio.example.com" }),
    ).toBe("https://studio.example.com");
  });
});

import "server-only";
import type { OAuthServerInfo } from "../../db/schema";
import { ToolSourceUrlError } from "../client";
import { oauthFetch, type OAuthOutboundOptions } from "./outbound";
import { OAuthRefusedError, type ResourceMetadata } from "./resource";

/**
 * Metadata discovery for OAuth tool sources (010 FR-002, research R4, R12).
 * Every request goes through the guarded outbound fetch (FR-015): public addresses,
 * pinned connection, no redirects. Responses are capped and parsed as JSON only.
 */
const MAX_METADATA_BYTES = 64 * 1024;
const TIMEOUT_MS = 8_000;

export class DiscoveryError extends Error {}

async function getJson(
  url: string,
  opts: OAuthOutboundOptions,
): Promise<Record<string, unknown> | null> {
  let res: Response;
  try {
    res = await oauthFetch(opts)(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    // An address the guard refuses is a refusal, not a missing document.
    if (e instanceof ToolSourceUrlError) throw new OAuthRefusedError(e.message);
    return null;
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const text = await readCapped(res, MAX_METADATA_BYTES);
  if (text === null) return null;
  try {
    const body = JSON.parse(text) as unknown;
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Reads at most `max` bytes, then stops and cancels the rest (owner review of #41): an
 * oversized or endless response is never read in full. Null when it's too large.
 */
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  return Buffer.concat(chunks).toString("utf8");
}

function wellKnown(base: URL, name: string): string[] {
  const path = base.pathname.replace(/\/+$/, "");
  const urls = [];
  if (path && path !== "/")
    urls.push(`${base.origin}/.well-known/${name}${path}`);
  urls.push(`${base.origin}/.well-known/${name}`);
  return urls;
}

/**
 * The MCP server's protected-resource metadata (RFC 9728), from its own origin only,
 * or null when it publishes none.
 */
export async function discoverResource(
  sourceUrl: string,
  opts: OAuthOutboundOptions = {},
): Promise<
  | (ResourceMetadata & { resource_name?: string; scopes_supported?: string[] })
  | null
> {
  for (const url of wellKnown(new URL(sourceUrl), "oauth-protected-resource")) {
    const body = await getJson(url, opts);
    if (!body) continue;
    const servers = Array.isArray(body.authorization_servers)
      ? body.authorization_servers.filter(
          (s): s is string => typeof s === "string",
        )
      : [];
    return {
      resource: typeof body.resource === "string" ? body.resource : undefined,
      authorization_servers: servers,
      resource_name:
        typeof body.resource_name === "string"
          ? body.resource_name.slice(0, 80)
          : undefined,
      scopes_supported: Array.isArray(body.scopes_supported)
        ? body.scopes_supported.filter(
            (s): s is string => typeof s === "string",
          )
        : undefined,
    };
  }
  return null;
}

const sameIssuer = (a: string, b: string) =>
  a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : undefined;

/**
 * The authorization server's metadata (RFC 8414, then OpenID discovery). Its `issuer`
 * must equal the issuer we asked for, and its endpoints must be URLs.
 */
export async function discoverServer(
  issuer: string,
  opts: OAuthOutboundOptions = {},
): Promise<OAuthServerInfo> {
  const base = new URL(issuer);
  const candidates = [
    ...wellKnown(base, "oauth-authorization-server"),
    ...wellKnown(base, "openid-configuration"),
  ];
  for (const url of [...new Set(candidates)]) {
    const body = await getJson(url, opts);
    if (!body) continue;
    if (typeof body.issuer !== "string" || !sameIssuer(body.issuer, issuer))
      throw new DiscoveryError(
        "The sign-in server's metadata names another issuer",
      );
    const endpoint = (k: string) => {
      const v = body[k];
      if (typeof v !== "string") return undefined;
      try {
        return new URL(v).href;
      } catch {
        return undefined;
      }
    };
    const authorizationEndpoint = endpoint("authorization_endpoint");
    const tokenEndpoint = endpoint("token_endpoint");
    if (!authorizationEndpoint || !tokenEndpoint)
      throw new DiscoveryError("The sign-in server's metadata is incomplete");
    return {
      issuer: body.issuer,
      authorizationServerUrl: new URL(issuer).href,
      authorizationEndpoint,
      tokenEndpoint,
      registrationEndpoint: endpoint("registration_endpoint"),
      revocationEndpoint: endpoint("revocation_endpoint"),
      tokenAuthMethods: strings(body.token_endpoint_auth_methods_supported),
      revocationAuthMethods: strings(
        body.revocation_endpoint_auth_methods_supported,
      ),
      issParameterSupported:
        body.authorization_response_iss_parameter_supported === true,
    };
  }
  throw new DiscoveryError("The sign-in server publishes no metadata");
}

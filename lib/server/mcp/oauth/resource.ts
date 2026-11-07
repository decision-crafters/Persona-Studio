/**
 * Pure checks for OAuth tool sources (010 research R4, threat-model T3).
 * No "server-only" import: unit-tested directly.
 */

export class OAuthRefusedError extends Error {}

/** The parts of protected-resource metadata we rely on. */
export type ResourceMetadata = {
  resource?: string;
  authorization_servers?: string[];
};

function stripTrailingSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

/**
 * The canonical resource URL that keys a shared sign-in (research R8): origin plus path,
 * no query, no fragment, no trailing slash. When the metadata names a `resource`, it must
 * be on the source's origin and the source path must start with the resource path;
 * then the metadata's value is used.
 */
export function canonicalResource(
  sourceUrl: string,
  metadata?: ResourceMetadata,
): string {
  const source = new URL(sourceUrl);
  const own = `${source.origin}${stripTrailingSlash(source.pathname)}`;
  if (!metadata?.resource) return own;
  let resource: URL;
  try {
    resource = new URL(metadata.resource);
  } catch {
    throw new OAuthRefusedError("The server's resource metadata is invalid");
  }
  const path = stripTrailingSlash(resource.pathname);
  const sourcePath = stripTrailingSlash(source.pathname);
  if (
    resource.origin !== source.origin ||
    !(path === "/" || sourcePath === path || sourcePath.startsWith(`${path}/`))
  )
    throw new OAuthRefusedError(
      "The server's resource metadata names a different server",
    );
  return `${resource.origin}${path === "/" ? "" : path}`;
}

function sameIssuer(a: string, b: string): boolean {
  try {
    return (
      stripTrailingSlash(new URL(a).href) ===
      stripTrailingSlash(new URL(b).href)
    );
  } catch {
    return false;
  }
}

/** FR-002: only an authorization server the MCP server's own metadata lists. */
export function assertIssuerListed(
  issuer: string,
  metadata: ResourceMetadata | undefined,
): void {
  const listed = metadata?.authorization_servers ?? [];
  if (!listed.some((s) => sameIssuer(s, issuer)))
    throw new OAuthRefusedError(
      "That sign-in server isn't listed by the tool source",
    );
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Checks an authorization URL before the browser is sent there (contracts/oauth-flow.md):
 * https (or loopback http when allowed), on the issuer's host or the metadata's
 * authorization_endpoint host, with code + S256 PKCE + state + resource and our
 * redirect URI.
 */
export function checkAuthorizationUrl(
  raw: string,
  opts: {
    issuer: string;
    authorizationEndpoint?: string;
    redirectUri: string;
    allowLoopbackHttp: boolean;
  },
): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new OAuthRefusedError("The sign-in address is invalid");
  }
  const loopbackHttp =
    url.protocol === "http:" &&
    LOOPBACK.has(url.hostname) &&
    opts.allowLoopbackHttp;
  if (url.protocol !== "https:" && !loopbackHttp)
    throw new OAuthRefusedError("The sign-in address must use https");
  if (url.username || url.password)
    throw new OAuthRefusedError("The sign-in address is invalid");
  const hosts = new Set<string>([new URL(opts.issuer).host]);
  if (opts.authorizationEndpoint)
    hosts.add(new URL(opts.authorizationEndpoint).host);
  if (!hosts.has(url.host))
    throw new OAuthRefusedError(
      "The sign-in address is on a different server than the one listed",
    );
  const q = url.searchParams;
  if (
    q.get("response_type") !== "code" ||
    q.get("code_challenge_method") !== "S256" ||
    !q.get("code_challenge") ||
    !q.get("state") ||
    !q.get("resource") ||
    q.get("redirect_uri") !== opts.redirectUri
  )
    throw new OAuthRefusedError("The sign-in request is incomplete");
  return url;
}

/** A tool source needs the owner to sign in (again) before it can be used (010 FR-010). */
export class SignInNeededError extends Error {
  constructor(readonly reconnect: boolean) {
    super(
      reconnect
        ? "Sign in again to use this source"
        : "Sign in to use this source",
    );
  }
}

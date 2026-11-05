import "server-only";
import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
import { decryptSecret } from "../crypto";
import { assertPublicHost, UrlRefusedError, type Resolver } from "../ssrf";

/**
 * Per-request MCP client factory (research R8, T078).
 *
 * - The auth header is decrypted here, on the server, only for the outgoing request.
 *   It is never returned, logged, or placed in prompts (FR-025).
 * - Only public https hosts (or loopback http in development) are contacted; every
 *   request is re-checked at send time with a fresh DNS lookup (`guardedToolFetch`).
 * - Redirects are refused (`redirect: 'error'`), so a source can't bounce the request,
 *   and its credential, to another host.
 * - Callers close the client when the request ends (chat: in `onEnd`).
 */
export type ToolSourceConnection = {
  url: string;
  transport: "http" | "sse";
  authHeaderName: string | null;
  authHeaderCiphertext: Buffer | Uint8Array | null;
};

export class ToolSourceUrlError extends Error {}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

type Env = Record<string, string | undefined>;

function loopbackAllowed(env: Env): boolean {
  // Loopback http is for development and the e2e build (`next start`, which sets
  // NODE_ENV=production) via an explicit opt-in. Never on a Vercel production deploy.
  return (
    env.VERCEL_ENV !== "production" &&
    (env.NODE_ENV !== "production" || env.ALLOW_LOOPBACK_TOOL_SOURCES === "1")
  );
}

/**
 * Tool source URLs must be https on a public address: the host must not be localhost
 * or `.internal`, and every address it resolves to must be outside the private and
 * reserved blocks (same guard as knowledge URLs, `lib/server/ssrf.ts`). Plain http is
 * allowed only for a loopback host outside production (or with
 * ALLOW_LOOPBACK_TOOL_SOURCES=1 off Vercel production), for local servers such as
 * `pnpm mcp:fake`.
 */
export async function validateToolSourceUrl(
  raw: string,
  opts: { env?: Env; resolve?: Resolver } = {},
): Promise<URL> {
  const env = opts.env ?? process.env;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ToolSourceUrlError(
      "Enter a full URL, like https://example.com/mcp",
    );
  }
  if (url.username || url.password)
    throw new ToolSourceUrlError(
      "Put credentials in the auth header, not in the URL",
    );
  if (
    url.protocol === "http:" &&
    LOOPBACK.has(url.hostname) &&
    loopbackAllowed(env)
  )
    return url;
  if (url.protocol !== "https:")
    throw new ToolSourceUrlError(
      "Tool sources must use https (http only for localhost during development)",
    );
  try {
    await assertPublicHost(url, opts.resolve);
  } catch (e) {
    if (e instanceof UrlRefusedError)
      throw new ToolSourceUrlError(
        /resolved/.test(e.message)
          ? "That host could not be resolved"
          : "Tool sources must be on a public address, not a private or internal one",
      );
    throw e;
  }
  return url;
}

/**
 * fetch for MCP transports: re-validates every request URL (including SSE message
 * endpoints the server announces) with a fresh DNS lookup, and never follows redirects.
 */
export function guardedToolFetch(
  opts: { env?: Env; resolve?: Resolver; fetchImpl?: typeof fetch } = {},
): typeof fetch {
  const base = opts.fetchImpl ?? fetch;
  return async (input, init) => {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    await validateToolSourceUrl(raw, opts);
    return base(input, { ...init, redirect: "error" });
  };
}

export function authHeaders(
  source: Pick<ToolSourceConnection, "authHeaderName" | "authHeaderCiphertext">,
): Record<string, string> {
  if (!source.authHeaderName || !source.authHeaderCiphertext) return {};
  return {
    [source.authHeaderName]: decryptSecret(
      Buffer.from(source.authHeaderCiphertext),
    ),
  };
}

export async function openMcpClient(
  source: ToolSourceConnection,
  opts: {
    timeoutMs?: number;
    env?: Env;
    resolve?: Resolver;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<MCPClient> {
  const url = await validateToolSourceUrl(source.url, opts);
  return createMCPClient({
    transport: {
      type: source.transport,
      url: url.href,
      headers: authHeaders(source),
      redirect: "error",
      fetch: guardedToolFetch(opts),
    },
    initializationOptions: { timeout: opts.timeoutMs ?? 10_000 },
    name: "persona-studio",
  });
}

/** A short, credential-free reason for the Tools tab and the chat banner. */
export function describeSourceError(e: unknown): string {
  const status = (e as { statusCode?: number })?.statusCode;
  if (status === 401 || status === 403)
    return "The server refused the credentials (check the auth header)";
  if (status === 404) return "No MCP endpoint at this URL";
  if (e instanceof ToolSourceUrlError) return e.message;
  const msg = e instanceof Error ? e.message : String(e);
  if (/redirect/i.test(msg))
    return "The server tried to redirect; redirects are not followed";
  if (/timed? ?out|timeout|abort/i.test(msg))
    return "The server did not answer in time";
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|network/i.test(msg))
    return "Couldn't reach the server";
  return "The server returned an error";
}

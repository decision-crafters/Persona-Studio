import "server-only";
import {
  createMCPClient,
  type MCPClient,
  type OAuthClientProvider,
} from "@ai-sdk/mcp";
import { decryptSecret } from "../crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { logWarn } from "../log";
import { pinnedFetch, type PinnedFetch } from "../net/pinned-fetch";
import { assertPublicHost, UrlRefusedError, type Resolver } from "../ssrf";
import { SignInNeededError } from "./oauth/resource";

/**
 * Per-request MCP client factory (research R8, T078).
 *
 * - The auth header is decrypted here, on the server, only for the outgoing request.
 *   It is never returned, logged, or placed in prompts (FR-025).
 * - Only public https hosts (or loopback http in development) are contacted; every
 *   request is re-checked at send time with a fresh DNS lookup, and the connection is
 *   pinned to the addresses that passed (`guardedToolFetch`, 009 O2).
 * - Tool calls are never retried by the client (`maxRetries: 0`), so a call reaches the
 *   server at most once per approved execution (009 P2).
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

/** Whether loopback http tool sources (and OAuth servers) are accepted here (009 O6). */
export function loopbackToolSourcesAllowed(env: Env = process.env): boolean {
  return loopbackAllowed(env);
}

function loopbackAllowed(env: Env): boolean {
  // Loopback http is for development and the e2e build (`next start`, which sets
  // NODE_ENV=production) via an explicit opt-in. Never on a Vercel production deploy.
  return (
    env.VERCEL_ENV !== "production" &&
    (env.NODE_ENV !== "production" || env.ALLOW_LOOPBACK_TOOL_SOURCES === "1")
  );
}

/**
 * True when a production build accepts loopback tool sources because of the test-only
 * opt-in (009 O6). The Tools tab shows a notice, and the server warns once per process.
 */
export function loopbackOptInActive(env: Env = process.env): boolean {
  return (
    env.NODE_ENV === "production" &&
    env.ALLOW_LOOPBACK_TOOL_SOURCES === "1" &&
    env.VERCEL_ENV !== "production"
  );
}

let warnedLoopback = false;
function warnLoopbackOnce(env: Env) {
  if (warnedLoopback || !loopbackOptInActive(env)) return;
  warnedLoopback = true;
  logWarn(
    "tools",
    "ALLOW_LOOPBACK_TOOL_SOURCES=1 is set in a production build: loopback tool sources are accepted. This is for tests only; unset it on real deployments.",
  );
}

/** Test hook: lets a test observe the once-per-process warning again. */
export function resetLoopbackWarningForTests() {
  warnedLoopback = false;
}

const systemResolver: Resolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((r) => r.address);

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
  return (await checkToolSourceUrl(raw, opts)).url;
}

/** Like validateToolSourceUrl, and also returns the checked addresses to connect to. */
export async function checkToolSourceUrl(
  raw: string,
  opts: { env?: Env; resolve?: Resolver } = {},
): Promise<{ url: URL; addresses: string[] }> {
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
  ) {
    warnLoopbackOnce(env);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = isIP(host)
      ? [host]
      : (await (opts.resolve ?? systemResolver)(host)).filter(
          (a) => a === "127.0.0.1" || a === "::1",
        );
    if (!addresses.length)
      throw new ToolSourceUrlError("That host could not be resolved");
    return { url, addresses };
  }
  if (url.protocol !== "https:")
    throw new ToolSourceUrlError(
      "Tool sources must use https (http only for localhost during development)",
    );
  let addresses: string[];
  try {
    addresses = await assertPublicHost(url, opts.resolve);
  } catch (e) {
    if (e instanceof UrlRefusedError)
      throw new ToolSourceUrlError(
        /resolved/.test(e.message)
          ? "That host could not be resolved"
          : "Tool sources must be on a public address, not a private or internal one",
      );
    throw e;
  }
  return { url, addresses };
}

/**
 * fetch for MCP transports: re-validates every request URL (including SSE message
 * endpoints the server announces) with a fresh DNS lookup, connects only to the
 * addresses that passed (009 O2), and never follows redirects. `fetchImpl` is a test
 * seam that bypasses pinning; `pinnedFetchImpl` replaces the pinned fetch in tests.
 */
export function guardedToolFetch(
  opts: {
    env?: Env;
    resolve?: Resolver;
    fetchImpl?: typeof fetch;
    pinnedFetchImpl?: PinnedFetch;
  } = {},
): typeof fetch {
  const pinned = opts.pinnedFetchImpl ?? pinnedFetch;
  return async (input, init) => {
    let url: string | URL;
    let requestInit: RequestInit = init ?? {};
    if (typeof input === "string" || input instanceof URL) url = input;
    else {
      url = input.url;
      requestInit = {
        method: input.method,
        headers: input.headers,
        body: input.body,
        signal: input.signal,
        ...({ duplex: "half" } as object),
        ...init,
      };
    }
    const { addresses } = await checkToolSourceUrl(String(url), opts);
    const guarded: RequestInit = { ...requestInit, redirect: "error" };
    if (opts.fetchImpl)
      return opts.fetchImpl(input, { ...init, redirect: "error" });
    return pinned(url, guarded, addresses);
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
    /** 010: the sign-in for an OAuth source; its tokens are attached by the transport. */
    authProvider?: OAuthClientProvider;
  } = {},
): Promise<MCPClient> {
  const url = await validateToolSourceUrl(source.url, opts);
  return createMCPClient({
    transport: {
      type: source.transport,
      url: url.href,
      // FR-001a: an OAuth source never sends a header credential (the database
      // check also keeps its header columns empty).
      headers: opts.authProvider ? {} : authHeaders(source),
      ...(opts.authProvider ? { authProvider: opts.authProvider } : {}),
      redirect: "error",
      fetch: guardedToolFetch(opts),
    },
    initializationOptions: { timeout: opts.timeoutMs ?? 10_000 },
    maxRetries: 0,
    name: "persona-studio",
  });
}

/** A short, credential-free reason for the Tools tab and the chat banner. */
export function describeSourceError(e: unknown): string {
  if (e instanceof SignInNeededError) return e.message;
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

/** Longest a single MCP tool call may take before it fails (009 O7). */
export const TOOL_CALL_TIMEOUT_MS = 30_000;

/**
 * Calls an MCP tool once, with a time limit (009 O7). The client never retries
 * (`maxRetries: 0` in openMcpClient), so an approved call reaches the server at most once.
 */
export function callToolWithTimeout(
  client: MCPClient,
  name: string,
  args: Record<string, unknown>,
  timeoutMs: number = TOOL_CALL_TIMEOUT_MS,
) {
  return client.callTool({
    name,
    arguments: args,
    options: { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) },
  });
}

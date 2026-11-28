import { createMCPClient } from "@ai-sdk/mcp";
import { callToolWithTimeout, guardedToolFetch } from "../mcp/client";
import type { LearnResult } from "./demo-model";

/**
 * The sandbox's one tool (016 research R5, FR-009, threat row DM2): Microsoft Learn's
 * public MCP server, search only. `microsoft_docs_fetch` takes any URL and is never
 * offered. Requests go through the 009 outbound guards (fresh DNS checks, pinned
 * addresses, no redirects) to exactly one host. A 10 s timeout, no retries, and the
 * result cut to 3 items of at most 1,000 characters, treated as untrusted data.
 *
 * Checked 2026-11-28: the endpoint answers search with
 * `{ results: [{ title, content (Markdown), contentUrl }] }` (10 results, some over 20 KB).
 */
type Env = Record<string, string | undefined>;

export const LEARN_ENDPOINT = "https://learn.microsoft.com/api/mcp";
const LEARN_HOST = "learn.microsoft.com";
const MAX_QUERY = 200;
const MAX_RESULTS = 3;
const MAX_CONTENT = 1000;
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export class LearnError extends Error {}

/**
 * The endpoint to call. Tests point it at the fake MCP server with DEMO_LEARN_URL, which
 * must be a loopback address and is refused on Vercel production (like 009 O6).
 */
export function learnEndpoint(env: Env = process.env): string {
  const override = env.DEMO_LEARN_URL;
  if (!override) return LEARN_ENDPOINT;
  if (env.VERCEL_ENV === "production")
    throw new LearnError("The demo tool can't be redirected in production");
  let url: URL;
  try {
    url = new URL(override);
  } catch {
    throw new LearnError("Invalid demo tool address");
  }
  if (!LOOPBACK.has(url.hostname))
    throw new LearnError("The demo tool only reaches Microsoft Learn");
  return url.href;
}

function clean(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CONTENT);
}

function learnUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && u.hostname === LEARN_HOST ? u.href : null;
  } catch {
    return null;
  }
}

/** Reads the search result, from structured content or its JSON text. */
export function parseLearnResults(result: unknown): LearnResult[] {
  const r = result as {
    structuredContent?: { results?: unknown };
    content?: { type?: string; text?: string }[];
  } | null;
  let items: unknown = r?.structuredContent?.results;
  if (!Array.isArray(items)) {
    const text = r?.content?.find((c) => c.type === "text")?.text;
    try {
      items = text ? JSON.parse(text).results : undefined;
    } catch {
      items = undefined;
    }
  }
  if (!Array.isArray(items)) return [];
  const out: LearnResult[] = [];
  for (const item of items) {
    const i = item as {
      title?: unknown;
      content?: unknown;
      contentUrl?: unknown;
    };
    const url = learnUrl(i.contentUrl);
    if (!url || typeof i.title !== "string" || typeof i.content !== "string")
      continue;
    out.push({ title: i.title.slice(0, 200), url, content: clean(i.content) });
    if (out.length === MAX_RESULTS) break;
  }
  return out;
}

export async function searchLearn(
  query: string,
  {
    env = process.env,
    timeoutMs = 10_000,
  }: { env?: Env; timeoutMs?: number } = {},
): Promise<LearnResult[]> {
  const endpoint = learnEndpoint(env);
  let client: Awaited<ReturnType<typeof createMCPClient>> | undefined;
  try {
    client = await createMCPClient({
      transport: {
        type: "http",
        url: endpoint,
        redirect: "error",
        fetch: guardedToolFetch({ env }),
      },
      initializationOptions: { timeout: timeoutMs },
      maxRetries: 0,
      name: "persona-studio-demo",
    });
    const result = (await callToolWithTimeout(
      client,
      "microsoft_docs_search",
      { query: query.slice(0, MAX_QUERY) },
      timeoutMs,
    )) as { isError?: boolean };
    if (result?.isError) throw new LearnError("The search failed");
    return parseLearnResults(result);
  } catch (e) {
    if (e instanceof LearnError) throw e;
    throw new LearnError("Microsoft Learn couldn't be reached");
  } finally {
    await client?.close().catch(() => {});
  }
}

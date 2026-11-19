import type { Resolver } from "@/lib/server/ssrf";

/**
 * A test-only page fetcher for research runs (007 T021). It serves synthetic pages by URL
 * through the normal SSRF-guarded fetch: the guard still checks the URL and the resolved
 * address, then calls this fetch instead of the network. Refused outside the mock model,
 * and always in production, so it can't replace real fetching on a deployment.
 */
export const FIXTURE_ORIGIN = "https://research.fixture.test";
/** A public address the guard accepts; never contacted, because the fetch is injected. */
const STAND_IN_ADDRESS = "93.184.215.14";

type Env = Record<string, string | undefined>;

export function testFetcherAllowed(env: Env = process.env): boolean {
  return (
    env.AI_PROVIDER === "mock" &&
    env.NODE_ENV !== "production" &&
    env.VERCEL_ENV !== "production"
  );
}

export function createTestFetchOptions(
  pages: Record<string, string>,
  env: Env = process.env,
): { resolve: Resolver; fetchImpl: typeof fetch } {
  if (!testFetcherAllowed(env))
    throw new Error(
      "The test page fetcher is only for tests with the mock model.",
    );
  const host = new URL(FIXTURE_ORIGIN).hostname;
  const resolve: Resolver = async (h) => (h === host ? [STAND_IN_ADDRESS] : []);
  const fetchImpl = (async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const html = pages[url.replace(/\/$/, "")] ?? pages[url];
    return html === undefined
      ? new Response("Not found", { status: 404 })
      : new Response(html, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
  }) as typeof fetch;
  return { resolve, fetchImpl };
}

/**
 * Fetch options for a fixture URL in tests: the pages in RESEARCH_FIXTURE_DIR (`*.html`,
 * served at FIXTURE_ORIGIN/<name>). Undefined for any other URL, or outside tests.
 */
export async function fixtureFetchOptionsFor(
  url: string,
  env: Env = process.env,
): Promise<{ resolve: Resolver; fetchImpl: typeof fetch } | undefined> {
  if (!testFetcherAllowed(env) || !env.RESEARCH_FIXTURE_DIR) return undefined;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  if (host !== new URL(FIXTURE_ORIGIN).hostname) return undefined;
  const { readdir, readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  const dir = env.RESEARCH_FIXTURE_DIR;
  const pages: Record<string, string> = {};
  for (const f of await readdir(dir))
    if (f.endsWith(".html"))
      pages[`${FIXTURE_ORIGIN}/${f.slice(0, -5)}`] = await readFile(
        path.join(dir, f),
        "utf8",
      );
  return createTestFetchOptions(pages, env);
}

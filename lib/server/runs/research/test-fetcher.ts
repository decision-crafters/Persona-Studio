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

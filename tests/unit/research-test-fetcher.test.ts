import { describe, expect, it } from "vitest";
import {
  FIXTURE_ORIGIN,
  createTestFetchOptions,
  testFetcherAllowed,
} from "@/lib/server/runs/research/test-fetcher";

/** 007 T021: the test page fetcher works only with the mock model, never in production. */
describe("research test fetcher", () => {
  const pages = { [`${FIXTURE_ORIGIN}/a`]: "<p>A</p>" };

  it("is refused in production and without the mock model", () => {
    for (const env of [
      { AI_PROVIDER: "mock", NODE_ENV: "production" },
      { AI_PROVIDER: "mock", NODE_ENV: "test", VERCEL_ENV: "production" },
      { AI_PROVIDER: "ollama", NODE_ENV: "test" },
      {},
    ]) {
      expect(testFetcherAllowed(env)).toBe(false);
      expect(() => createTestFetchOptions(pages, env)).toThrow();
    }
  });

  it("serves fixture pages and resolves only the fixture host", async () => {
    const env = { AI_PROVIDER: "mock", NODE_ENV: "test" };
    const { resolve, fetchImpl } = createTestFetchOptions(pages, env);
    expect(await resolve("research.fixture.test")).toEqual(["93.184.215.14"]);
    expect(await resolve("example.org")).toEqual([]);
    const ok = await fetchImpl(`${FIXTURE_ORIGIN}/a`);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("<p>A</p>");
    expect((await fetchImpl(`${FIXTURE_ORIGIN}/missing`)).status).toBe(404);
  });
});

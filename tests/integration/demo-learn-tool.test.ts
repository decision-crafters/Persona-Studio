import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LEARN_ENDPOINT,
  LearnError,
  learnEndpoint,
  parseLearnResults,
  searchLearn,
} from "@/lib/server/demo/learn-tool";
import { startFakeMcpServer } from "../fake-mcp/server";

/**
 * 016 T024 (research R5, threat row DM2): the sandbox's one tool. Only
 * `microsoft_docs_search` on learn.microsoft.com, through the 009 outbound guards, with a
 * 10 s timeout, no retries, and the result cut to 3 items of 1,000 characters.
 */
let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
let slow: Awaited<ReturnType<typeof startFakeMcpServer>>;
let failing: Awaited<ReturnType<typeof startFakeMcpServer>>;

beforeAll(async () => {
  fake = await startFakeMcpServer({
    learn: {
      results: Array.from({ length: 5 }, (_, i) => ({
        title: `Result ${i + 1}`,
        content: `# Heading\n![img](https://learn.microsoft.com/x.png) Step ${i + 1}. ${"word ".repeat(400)}`,
        contentUrl: `https://learn.microsoft.com/azure/page-${i + 1}`,
      })),
    },
  });
  slow = await startFakeMcpServer({ learn: {}, callDelayMs: 1500 });
  failing = await startFakeMcpServer({ learn: { error: "Search is down." } });
});
afterAll(async () => {
  await Promise.all([fake.close(), slow.close(), failing.close()]);
});

describe("the Microsoft Learn endpoint", () => {
  it("is learn.microsoft.com by default", () => {
    expect(LEARN_ENDPOINT).toBe("https://learn.microsoft.com/api/mcp");
    expect(learnEndpoint({})).toBe(LEARN_ENDPOINT);
  });

  it("takes a loopback override for tests, but never on Vercel production", () => {
    const local = "http://127.0.0.1:4115/mcp";
    expect(learnEndpoint({ DEMO_LEARN_URL: local })).toBe(local);
    expect(() =>
      learnEndpoint({ DEMO_LEARN_URL: local, VERCEL_ENV: "production" }),
    ).toThrow(LearnError);
  });

  it("refuses an override to any other host", () => {
    for (const url of [
      "https://evil.example/mcp",
      "https://learn.microsoft.com.evil.example/mcp",
      "http://learn.microsoft.com/api/mcp",
    ])
      expect(() => learnEndpoint({ DEMO_LEARN_URL: url })).toThrow(LearnError);
  });
});

describe("searchLearn", () => {
  it("calls only microsoft_docs_search, with the query", async () => {
    const results = await searchLearn("create a storage account", {
      env: { DEMO_LEARN_URL: fake.url },
    });
    expect(fake.calls).toEqual([
      {
        name: "microsoft_docs_search",
        arguments: { query: "create a storage account" },
      },
    ]);
    expect(results).toHaveLength(3);
    for (const r of results) {
      expect(r.content.length).toBeLessThanOrEqual(1000);
      expect(r.content).not.toContain("![");
      expect(r.content).not.toMatch(/^#/);
      expect(r.url).toMatch(/^https:\/\/learn\.microsoft\.com\//);
    }
  });

  it("caps the query at 200 characters", async () => {
    fake.calls.length = 0;
    await searchLearn("q".repeat(500), { env: { DEMO_LEARN_URL: fake.url } });
    expect(String(fake.calls[0].arguments.query)).toHaveLength(200);
  });

  it("gives up after the timeout, once, without retrying", async () => {
    await expect(
      searchLearn("x", { env: { DEMO_LEARN_URL: slow.url }, timeoutMs: 300 }),
    ).rejects.toBeInstanceOf(LearnError);
    // After the slow server would have answered, it saw at most the one call: no retry.
    await new Promise((r) => setTimeout(r, 1700));
    expect(
      slow.calls.filter((c) => c.name === "microsoft_docs_search").length,
    ).toBeLessThanOrEqual(1);
  });

  it("turns a tool error into a LearnError", async () => {
    await expect(
      searchLearn("x", { env: { DEMO_LEARN_URL: failing.url } }),
    ).rejects.toBeInstanceOf(LearnError);
  });
});

describe("parseLearnResults", () => {
  it("reads the structured content, or the JSON text", () => {
    const body = {
      results: [
        {
          title: "T",
          content: "C.",
          contentUrl: "https://learn.microsoft.com/a",
        },
      ],
    };
    expect(parseLearnResults({ structuredContent: body, content: [] })).toEqual(
      [{ title: "T", content: "C.", url: "https://learn.microsoft.com/a" }],
    );
    expect(
      parseLearnResults({
        content: [{ type: "text", text: JSON.stringify(body) }],
      }),
    ).toHaveLength(1);
  });

  it("drops results that don't point at learn.microsoft.com over https", () => {
    expect(
      parseLearnResults({
        structuredContent: {
          results: [
            {
              title: "Bad",
              content: "x",
              contentUrl: "https://evil.example/a",
            },
            { title: "Bad", content: "x", contentUrl: "javascript:alert(1)" },
            {
              title: "Good",
              content: "y",
              contentUrl: "https://learn.microsoft.com/b",
            },
          ],
        },
      }).map((r) => r.title),
    ).toEqual(["Good"]);
  });

  it("returns nothing for an unexpected shape", () => {
    expect(
      parseLearnResults({ content: [{ type: "text", text: "not json" }] }),
    ).toEqual([]);
    expect(parseLearnResults(null)).toEqual([]);
  });
});

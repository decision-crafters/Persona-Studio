import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { callToolWithTimeout, openMcpClient } from "@/lib/server/mcp/client";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";

/** 007 T020: the fake server's research tools, with web_search's annotation switchable. */
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
const results = [
  {
    url: `${FIXTURE_ORIGIN}/lamp-history`,
    title: "Lamp history",
    snippet: "Relit 1898",
  },
  {
    url: `${FIXTURE_ORIGIN}/keeper-log`,
    title: "Keeper's log",
    snippet: "3 March",
  },
];

async function tools(readOnly: boolean) {
  const fake = await startFakeMcpServer({ research: { readOnly, results } });
  const client = await openMcpClient({
    url: fake.url,
    transport: "http",
    authHeaderName: null,
    authHeaderCiphertext: null,
  });
  return { fake, client };
}

describe("fake research tools", () => {
  let ro: Awaited<ReturnType<typeof tools>>;
  beforeAll(async () => {
    ro = await tools(true);
  });
  afterAll(async () => {
    await ro.client.close();
    await ro.fake.close();
  });

  it("lists the research tools next to the notes tools", async () => {
    const { tools: list } = await ro.client.listTools();
    const names = list.map((t) => t.name);
    for (const n of [
      "web_search",
      "deep_research",
      "agent_start",
      "agent_status",
      "scrape",
      "lookup_note",
    ])
      expect(names).toContain(n);
    expect(
      list.find((t) => t.name === "web_search")?.annotations?.readOnlyHint,
    ).toBe(true);
  });

  it("returns fixture results, a report with mixed addresses, and an agent result", async () => {
    const search = JSON.stringify(
      await callToolWithTimeout(ro.client, "web_search", { query: "lamp" }),
    );
    expect(search).toContain(`${FIXTURE_ORIGIN}/lamp-history`);
    const report = JSON.stringify(
      await callToolWithTimeout(ro.client, "deep_research", { query: "lamp" }),
    );
    expect(report).toContain("10.0.0.5");
    expect(report).toContain("http://example.org/plain");
    const status = JSON.stringify(
      await callToolWithTimeout(ro.client, "agent_status", { id: "job-1" }),
    );
    expect(status).toContain("completed");
  });

  it("can drop web_search's read-only annotation", async () => {
    const plain = await tools(false);
    try {
      const { tools: list } = await plain.client.listTools();
      expect(
        list.find((t) => t.name === "web_search")?.annotations?.readOnlyHint,
      ).toBeUndefined();
    } finally {
      await plain.client.close();
      await plain.fake.close();
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  extractSuggestedUrls,
  finderInput,
  finderJobId,
  isFinderStatusTool,
  isFinderTool,
} from "@/lib/server/runs/research/finder";

/** 007 T064 (US5, FR-014, research R14): what a source finder's answer contributes. */
const text = (t: string) => ({ content: [{ type: "text", text: t }] });

describe("extractSuggestedUrls", () => {
  it("finds https URLs in plain text, Markdown links and nested JSON", () => {
    expect(
      extractSuggestedUrls(
        text(
          "See https://a.example/one and [two](https://b.example/two). Also https://a.example/one#x.",
        ),
        10,
      ),
    ).toEqual(["https://a.example/one", "https://b.example/two"]);
    expect(
      extractSuggestedUrls(
        text(
          JSON.stringify({
            status: "completed",
            data: {
              sources: [{ url: "https://c.example/three?utm_source=x" }],
            },
            urls: ["https://d.example/four"],
          }),
        ),
        10,
      ),
    ).toEqual(["https://c.example/three", "https://d.example/four"]);
  });

  it("drops http, private, loopback and internal addresses", () => {
    expect(
      extractSuggestedUrls(
        text(
          [
            "http://plain.example/x",
            "https://10.0.0.5/admin",
            "https://192.168.1.2/",
            "https://127.0.0.1/",
            "https://[::1]/",
            "https://localhost/a",
            "https://printer.local/",
            "https://wiki.internal/",
            "https://169.254.169.254/latest",
            "https://ok.example/keep",
          ].join(" "),
        ),
        10,
      ),
    ).toEqual(["https://ok.example/keep"]);
  });

  it("keeps at most the run's page limit", () => {
    const many = Array.from({ length: 8 }, (_, i) => `https://e.example/${i}`);
    expect(extractSuggestedUrls(text(many.join(" ")), 3)).toEqual(
      many.slice(0, 3),
    );
  });
});

describe("finder tools", () => {
  it("recognises research agents and their status tools by name", () => {
    for (const n of [
      "tavily_research",
      "firecrawl_agent",
      "deep_research",
      "agent_start",
    ])
      expect(isFinderTool(n)).toBe(true);
    for (const n of ["tavily_search", "firecrawl_scrape", "agent_status"])
      expect(isFinderTool(n)).toBe(false);
    for (const n of ["agent_status", "firecrawl_agent_status", "check_status"])
      expect(isFinderStatusTool(n)).toBe(true);
    expect(isFinderStatusTool("tavily_research")).toBe(false);
  });

  it("reads a job id from an async start, and nothing from a finished answer", () => {
    expect(
      finderJobId(text(JSON.stringify({ id: "job-1", status: "processing" }))),
    ).toBe("job-1");
    expect(finderJobId(text(JSON.stringify({ jobId: "j2" })))).toBe("j2");
    expect(finderJobId(text("A report. https://a.example/"))).toBeNull();
    expect(
      finderJobId(
        text(JSON.stringify({ id: "x", status: "completed", urls: [] })),
      ),
    ).toBeNull();
  });

  it("sends the question in the tool's own first text field", () => {
    expect(
      finderInput(
        { properties: { query: { type: "string" } }, required: ["query"] },
        "Q?",
        null,
      ),
    ).toEqual({ query: "Q?" });
    expect(
      finderInput(
        { properties: { prompt: { type: "string" } }, required: ["prompt"] },
        "Q?",
        "Only primary sources.",
      ),
    ).toEqual({ prompt: "Q?\n\nOnly primary sources." });
    expect(finderInput(undefined, "Q?", null)).toEqual({ query: "Q?" });
  });
});

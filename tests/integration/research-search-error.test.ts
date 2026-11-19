import { describe, expect, it } from "vitest";
import { searchErrorOf } from "@/lib/server/runs/research/steps";

/**
 * 007 US4-2: how a refused search is told apart from results. The Tavily body is the one
 * its MCP server returned for an invalid key on 2026-11-19 (live check V8).
 */
const text = (t: string, isError = false) => ({
  content: [{ type: "text", text: t }],
  isError,
});

describe("searchErrorOf", () => {
  it("reads Tavily's bad-key answer (isError false, a JSON error) as a refusal", () => {
    const tavily = text(
      JSON.stringify({
        error: "Search failed",
        status: 401,
        detail: { error: "Unauthorized: missing or invalid API key." },
        documentation:
          "https://docs.tavily.com/documentation/api-reference/endpoint/search",
      }),
    );
    expect(searchErrorOf(tavily)).toBe(
      "Search failed: Unauthorized: missing or invalid API key. (status 401)",
    );
  });

  it("reads an MCP error result as a refusal", () => {
    expect(searchErrorOf(text("Quota exceeded.\n Try later.", true))).toBe(
      "Quota exceeded. Try later.",
    );
  });

  it("leaves results, plain text and a JSON list alone", () => {
    expect(
      searchErrorOf(
        text(JSON.stringify({ results: [{ url: "https://a.example/" }] })),
      ),
    ).toBeNull();
    expect(
      searchErrorOf(text("See https://a.example/ and https://b.example/")),
    ).toBeNull();
    expect(
      searchErrorOf(text(JSON.stringify([{ url: "https://a.example/" }]))),
    ).toBeNull();
    expect(
      searchErrorOf(text(JSON.stringify({ status: 200, web: [] }))),
    ).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { normalizeUrl } from "@/lib/server/runs/research/url";

/**
 * 007 T019: one page, one URL. Lower-case host, no fragment, no tracking parameters, so the
 * same page returned twice is captured once (edge case).
 */
describe("research URL normalization", () => {
  it("lower-cases the host and drops the fragment", () => {
    expect(normalizeUrl("https://Example.ORG/Path/Page#section-2")).toBe(
      "https://example.org/Path/Page",
    );
  });

  it("removes tracking parameters and keeps the others in order", () => {
    expect(
      normalizeUrl(
        "https://example.org/a?utm_source=x&id=7&gclid=abc&utm_medium=y&fbclid=z&lang=en",
      ),
    ).toBe("https://example.org/a?id=7&lang=en");
    expect(normalizeUrl("https://example.org/a?utm_source=x")).toBe(
      "https://example.org/a",
    );
  });

  it("drops a default port", () => {
    expect(normalizeUrl("https://example.org:443/a")).toBe(
      "https://example.org/a",
    );
    expect(normalizeUrl("http://example.org:80/a")).toBe(
      "http://example.org/a",
    );
  });

  it("makes the same page returned twice one URL", () => {
    const a = normalizeUrl("https://EXAMPLE.org/doc?utm_campaign=q#top");
    const b = normalizeUrl("https://example.org/doc");
    expect(a).toBe(b);
  });

  it("refuses anything that isn't http or https, and nonsense", () => {
    for (const bad of [
      "ftp://example.org/a",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "not a url",
      "",
    ])
      expect(normalizeUrl(bad)).toBeNull();
  });
});

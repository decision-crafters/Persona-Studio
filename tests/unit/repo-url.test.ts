import { describe, expect, it } from "vitest";
import { deployUrl, publicRepoUrl } from "@/lib/repo-url";

/**
 * 016 T038 (FR-016, research R10; #187, #215): the public repository's address turns on the
 * GitHub links and the Deploy with Vercel button. Anything but a plain GitHub repository
 * address over https is ignored, so a typo never shows a broken or foreign link.
 */
describe("publicRepoUrl", () => {
  it("accepts https://github.com/<owner>/<repo>", () => {
    expect(publicRepoUrl("https://github.com/example/persona-studio")).toBe(
      "https://github.com/example/persona-studio",
    );
    expect(publicRepoUrl(" https://github.com/example/persona-studio/ ")).toBe(
      "https://github.com/example/persona-studio",
    );
  });

  it.each([
    undefined,
    "",
    "http://github.com/example/persona-studio",
    "https://gitlab.com/example/persona-studio",
    "https://github.com.evil.example/example/persona-studio",
    "https://github.com/example",
    "https://github.com/example/persona-studio/tree/main",
    "https://github.com/example/persona-studio?x=1",
    // Credentials in the address, built at runtime so secret scanners don't flag a fixture.
    [
      "https://",
      "someone",
      ":",
      "placeholder",
      "@github.com/example/persona-studio",
    ].join(""),
    "javascript:alert(1)",
  ])("ignores %s", (value) => {
    expect(publicRepoUrl(value)).toBeNull();
  });
});

describe("deployUrl", () => {
  it("links to Vercel's clone flow for the repository", () => {
    expect(deployUrl("https://github.com/example/persona-studio")).toBe(
      "https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fexample%2Fpersona-studio",
    );
  });
  it("is null without a valid repository address", () => {
    expect(deployUrl(undefined)).toBeNull();
    expect(deployUrl("https://example.com/repo")).toBeNull();
  });
});

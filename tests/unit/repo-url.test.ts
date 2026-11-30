import { describe, expect, it } from "vitest";
import { deployUrl, docUrl, publicRepoUrl } from "@/lib/repo-url";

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

/**
 * 018 T002 (FR-001–FR-003, FR-007; contracts/deploy-button.md): the one-click deploy. The
 * button creates a Neon database and a private Blob store, asks for the four values only the
 * deployer has, and carries no value for any of them.
 */
describe("deployUrl", () => {
  const url = deployUrl("https://github.com/example/persona-studio")!;
  const params = () => [...new URL(url).searchParams.entries()];
  const param = (k: string) => new URL(url).searchParams.get(k);

  it("opens Vercel's clone flow", () => {
    expect(url.startsWith("https://vercel.com/new/clone?")).toBe(true);
  });

  it("has exactly the contract's parameters, in order", () => {
    expect(params().map(([k]) => k)).toEqual([
      "repository-url",
      "project-name",
      "repository-name",
      "stores",
      "env",
      "envDescription",
      "envLink",
    ]);
    expect(param("repository-url")).toBe(
      "https://github.com/example/persona-studio",
    );
    expect(param("project-name")).toBe("persona-studio");
    expect(param("repository-name")).toBe("persona-studio");
  });

  it("creates a Neon database and a private Blob store", () => {
    expect(JSON.parse(param("stores")!)).toEqual([
      {
        type: "integration",
        integrationSlug: "neon",
        productSlug: "neon",
        protocol: "storage",
      },
      { type: "blob", access: "private" },
    ]);
  });

  it("asks for the four values, with a description and a link to the guide", () => {
    expect(param("env")).toBe(
      "OLLAMA_API_KEY,BETTER_AUTH_SECRET,APP_ENCRYPTION_KEY,OWNER_EMAIL",
    );
    expect(param("envDescription")).toBe(
      "Your Ollama Cloud API key, two random app secrets (one command each) and the owner's email. Every other setting is optional.",
    );
    expect(param("envLink")).toBe(
      "https://github.com/example/persona-studio/blob/main/docs/deploy.md#deploy-with-the-button",
    );
  });

  it("has no character that would end a Markdown link early", () => {
    expect(url).not.toMatch(/[()'!\s]/);
  });

  it("prefills nothing (FR-007)", () => {
    expect(param("envDefaults")).toBeNull();
    expect(url).not.toMatch(/=sk-|Bearer|password|secret=/i);
  });

  it("is null without a valid repository address", () => {
    expect(deployUrl(undefined)).toBeNull();
    expect(deployUrl("https://example.com/repo")).toBeNull();
  });
});

describe("docUrl (019)", () => {
  it("links to a document only when the repository is public", () => {
    expect(
      docUrl("https://github.com/acme/studio/", "account-recovery.md"),
    ).toBe("https://github.com/acme/studio/blob/main/docs/account-recovery.md");
    expect(docUrl(undefined, "account-recovery.md")).toBeNull();
    expect(docUrl("https://evil.test/acme/studio", "x.md")).toBeNull();
  });
});

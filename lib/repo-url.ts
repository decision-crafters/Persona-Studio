/**
 * The public repository's address (016 FR-016, research R10; #187, #215). Set
 * NEXT_PUBLIC_REPO_URL to `https://github.com/<owner>/<repo>` once the repository is
 * public. Until then, and for any other value, there is no GitHub link, no open-source
 * claim and no Deploy button.
 */
const REPO = /^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)\/?$/;

export function publicRepoUrl(value: string | undefined): string | null {
  const m = REPO.exec((value ?? "").trim());
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

/** A document in the public repository, or null while it has no public address. */
export function docUrl(value: string | undefined, file: string): string | null {
  const repo = publicRepoUrl(value);
  return repo && `${repo}/blob/main/docs/${file}`;
}

/** The Marketplace database and the private Blob store the deploy creates (018 R2, R3). */
const STORES = [
  {
    type: "integration",
    integrationSlug: "neon",
    productSlug: "neon",
    protocol: "storage",
  },
  { type: "blob", access: "private" },
];

/** The values only the deployer has. None is ever prefilled (018 FR-002, FR-007). */
const ENV = [
  "OLLAMA_API_KEY",
  "BETTER_AUTH_SECRET",
  "APP_ENCRYPTION_KEY",
  "OWNER_EMAIL",
];

const ENV_DESCRIPTION =
  "Your Ollama Cloud API key, two random app secrets (one command each) and the owner's email. Every other setting is optional.";

/**
 * The one-click Deploy with Vercel link for the repository, or null (018 FR-001–FR-003,
 * FR-007; contracts/deploy-button.md). Vercel clones the repository, creates a Neon
 * database and a private Blob store, and asks for the four values, linking to the deploy
 * guide. The README's button uses this same link (checked by a unit test).
 */
export function deployUrl(value: string | undefined): string | null {
  const repo = publicRepoUrl(value);
  if (!repo) return null;
  const params: [string, string][] = [
    ["repository-url", repo],
    ["project-name", "persona-studio"],
    ["repository-name", "persona-studio"],
    ["stores", JSON.stringify(STORES)],
    ["env", ENV.join(",")],
    ["envDescription", ENV_DESCRIPTION],
    ["envLink", `${repo}/blob/main/docs/deploy.md#deploy-with-the-button`],
  ];
  // Also encode ( ) ' and !, which encodeURIComponent leaves alone: raw parentheses would
  // end the README's Markdown link early.
  const encode = (v: string) =>
    encodeURIComponent(v).replace(
      /[()'!]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  return `https://vercel.com/new/clone?${params
    .map(([k, v]) => `${k}=${encode(v)}`)
    .join("&")}`;
}

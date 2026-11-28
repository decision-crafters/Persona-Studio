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

/** Vercel's clone flow for the repository, or null. */
export function deployUrl(value: string | undefined): string | null {
  const repo = publicRepoUrl(value);
  return repo
    ? `https://vercel.com/new/clone?repository-url=${encodeURIComponent(repo)}`
    : null;
}

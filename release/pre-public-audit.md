# Pre-public audit (R12)

**Date**: 2026-11-28 · **Covers**: `main` at `9df0262`, every branch and every PR head (`refs/pull/*`): 250 refs, 576 commits · **Run by**: Claude Code for the owner

This audit checks what could become public before the release: the git history, the files on `main`, and the GitHub issues, pull requests, comments and reviews. It looks for hostnames, keys and tokens, internal references (Relay message ids, agent ids, board-meeting details) and personal identifiers. Values below are masked. The scan inputs and raw results stay outside the repository.

## Decision recap (owner, 2026-11-28)

- **A new public repository.** The current repository is renamed and stays private as the archive, with its issues, PRs and comments. Its PR refs keep every original commit reachable, so publishing it in place would publish the history this audit cleans. The new public repository takes the original name and receives only the rewritten `main`.
- **Author and committer emails** become the owner's GitHub noreply address.
- **Relay ids and the deployment address** are removed from the current files and from the history.

## Method

| Scan        | Scope                                                                                                      | Tool                                                                                                                                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets     | all refs and PR heads                                                                                      | gitleaks 8.30.1 (`--redact`); TruffleHog 3.99.4 in Docker, the same pinned image as CI, all result types                                                                                                                                                                        |
| Patterns    | every added line in history, every commit message                                                          | a script over `git log -p`, covering `*.vercel.app`, `*.neon.tech`, Blob hosts, tunnels, public IPv4, `claude.ai` session links, `sk-…`, `gh?_…`, `Bearer …`, `*_API_KEY=`/`*_SECRET=`/`*_TOKEN=` with a value, `MSG-n`, `PRM-n`, `AGT-n`, "relay", board-meeting terms, emails |
| Identities  | author, committer and `Co-authored-by` on every commit                                                     | `git log`                                                                                                                                                                                                                                                                       |
| GitHub text | 271 issues and PRs (titles and bodies), 292 issue and PR comments, 4 PR reviews (0 inline review comments) | `gh api --paginate`, then the same patterns and gitleaks                                                                                                                                                                                                                        |
| Inventory   | every tracked file on `main`                                                                               | `pnpm release:inventory` (`release/inventory.md`)                                                                                                                                                                                                                               |

## Findings

### Secrets: none real

| Finding                                       | Where                                                                                                                                                     | Decision                                                                                                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gitleaks: 11 `generic-api-key`                | `tests/integration/settings.test.ts`, `secrets-sweep.test.ts`, `tests/unit/openai-compatible-provider.test.ts`, `benchmark-judges.test.ts`, `log.test.ts` | **Keep.** Synthetic canaries (`sk-bench…`, `gw-sweep…`, `k-012345…`), each with a test marker, which tests set to prove secrets never reach logs or stored data. |
| TruffleHog: 3 unverified                      | `tests/integration/mcp-client.test.ts` (2), `specs/013-persona-skills/contracts/sandbox.md` (1)                                                           | **Keep.** Known false positives (a `user:<password>@example.com` test URL, a TypeScript type name), already excluded in `.github/trufflehog-exclude.txt`.        |
| Pattern scan: `Bearer …`, `sk-…`, `*_SECRET=` | 17 test files and test helpers, `playwright.config.ts`, two 010 spec files                                                                                | **Keep.** Fixture tokens for the fake MCP servers and tests (`Bearer e2e-tool-token`, `Bearer fake-oauth…`, `CRON_SECRET=…789`).                                 |
| GitHub text: gitleaks                         | all issues, PRs, comments, reviews                                                                                                                        | No findings.                                                                                                                                                     |

Nothing needs rotating.

### Hostnames

| Finding                                        | Where                                                                                                                  | Decision                                                                |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The production deployment address `lumi…app`   | History: old versions of `docs/REPO-REVIEW.md` and `specs/001…/checklists/r4-live-check.md` (5 commits). `main`: none. | **Replace in history** with `example.vercel.app`.                       |
| The same address                               | GitHub: 236 Vercel bot comments                                                                                        | **No change.** They stay in the private archive.                        |
| `swr.vercel.app`                               | `THIRD_PARTY_NOTICES.md`                                                                                               | **Keep.** A library's public homepage in its licence notice.            |
| `console.neon.tech`                            | `.github/workflows/neon-preview-cleanup.yml`                                                                           | **Keep.** Neon's public console URL.                                    |
| Public IPv4 literals                           | SSRF tests (`93.184.215.14`, `93.184.216.34`, `8.8.8.8`); private and documentation ranges elsewhere                   | **Keep.** Well-known public test addresses (`example.com`, Google DNS). |
| `claude.ai` session links, tunnels, Blob hosts | none                                                                                                                   | —                                                                       |

### Internal references

| Finding                            | Where                                                                                                                                                                                                                                                                                                                                                              | Decision                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Relay message ids `MSG-n` (11 ids) | `main`: 7 files (`.specify/memory/roadmap.md`, `specs/001…/handoff.md`, `specs/001…/roadmap-reviews/debrief-2026-11-03T1905.md`, `specs/009…/reviews/removal-checks.md`, `specs/012…/checklists/live-check.md`, `specs/012…/reviews/preapproval.md`, `tests/unit/citation-dedupe.test.ts`). History: those files, the removed `ROADMAP.md`, and 5 commit messages. | **Replaced** with `[internal ref]` in this PR. **Replace in history.** |
| Agent registry ids `AGT-n` (2 ids) | `specs/012…/checklists/live-check.md`; history                                                                                                                                                                                                                                                                                                                     | **Replaced** with `[agent]`. **Replace in history.**                   |
| Relay ids in GitHub text           | 6 PR bodies (#8, #69, #83, #84, #86, #87) and 5 owner comments (#62–#67)                                                                                                                                                                                                                                                                                           | **No change.** They stay in the private archive.                       |
| Board-meeting details              | none, in files, history or GitHub text                                                                                                                                                                                                                                                                                                                             | —                                                                      |
| `PRM-n` ids                        | none                                                                                                                                                                                                                                                                                                                                                               | —                                                                      |

### Identities

| Finding                                                            | Where                                                                                                                       | Decision                                                                                       |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The owner's personal address (`tos…@gmail.com`)                    | author and committer on 781 commits                                                                                         | **Rewrite** to the owner's GitHub noreply address (`197…+tosin2013@users.noreply.github.com`). |
| The owner's work address (`tos…@dec….com`, under the company name) | 3 commits                                                                                                                   | **Rewrite** to the same noreply address, with the name "Tosin Akinosho".                       |
| `Co-authored-by` trailers                                          | 9 commits; already noreply addresses (the owner, Copilot)                                                                   | **Keep.**                                                                                      |
| Service identities                                                 | GitHub web merges (`noreply@github.com`), Cursor Agent (`cursor.com`), v0 (`vercel.com`), vercel[bot] and Copilot (noreply) | **Keep.** Public bot identities.                                                               |
| Emails in files                                                    | `THIRD_PARTY_NOTICES.md` (package authors' public addresses); two test fixtures (`a@b.co`, a `pass@…` URL credential)       | **Keep.**                                                                                      |

### Company name and chat ids (owner, 2026-11-28: scrub)

| Finding                                          | Where                                                                                                                                           | Decision                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The downstream company's name (`Dec… Cra…`, R13) | `main`: the constitution, the roadmap (6 places), `docs/REPO-REVIEW.md`, `specs/006…/spec.md`, `release/inventory.md`; history (12 added lines) | **Replaced** in this PR with generic wording ("the downstream organization", "the private downstream version"); the constitution goes to 1.0.1 (wording only). **Replace in history.** The GitHub organization `decision-crafters` stays in repository URLs, because the public repository lives there. |
| The company domain (`dec….com`)                  | `release/inventory.md` (author summary); history                                                                                                | **Replaced** with `example.com`. The commit addresses are rewritten (Identities).                                                                                                                                                                                                                       |
| A v0 chat id (`V0-Chat-Id:` trailer)             | quoted in `docs/REPO-REVIEW.md`; the first commits' messages                                                                                    | **Replaced** with `V0-Chat-Id: [removed]` in the file and in history.                                                                                                                                                                                                                                   |

### For the owner to decide (not scrubbed)

These aren't in the scope given (hostnames, keys, Relay ids, board details) and are left as they are unless the owner says otherwise:

- **Reviewer and agent names in docs and code comments:** "Grok review" (10 code comments in `lib/server/schedules/` and `repos/schedules.ts`), Openpersona, Grok Bot, Grok App and Muse (in the roadmap, the 001 handoff log and 009/012 reviews). They credit who reviewed what.
- **Links into the private archive.** Issue and PR references (`#62`, `#246`, …) in commit messages and docs, and two comment links in `specs/012…/reviews/preapproval.md`, point at this repository's numbers. In the new public repository, numbering starts again, so old `#n` references will auto-link to unrelated new issues or PRs. Suggested: a line in the README that `#n` references before the release refer to the private development history.

## Replacements (applied to history in Phase B)

| Find                              | Replace with                       | Applies to                     |
| --------------------------------- | ---------------------------------- | ------------------------------ |
| the deployment host               | `example.vercel.app`               | file contents, commit messages |
| `MSG-n` and ranges like `MSG-n–m` | `[internal ref]`                   | file contents, commit messages |
| `AGT-n`                           | `[agent]`                          | file contents, commit messages |
| personal and work addresses       | the owner's GitHub noreply address | authors, committers            |

The exact lists for `git filter-repo` are kept outside the repository, so they don't publish the values they replace.

## After the rewrite

**Rewritten 2026-11-28** from `main` at `14ecf82` (after #270, #271 and #272), with `git filter-repo` and the owner's go (gate 1). The result is `main` at `6d89518`: 579 commits, one branch, no tags.

| Check                                                           | Result                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Tree                                                            | Identical to `14ecf82` (tree `595de046`): only history changed, so that commit's passing CI covers the files         |
| Leftovers in every file version, commit message and author line | none: no Relay or agent ids, deployment address, company name or domain, v0 chat id, or personal or work address     |
| Authors and committers                                          | the owner's GitHub noreply address, and public service identities (GitHub web merges, Cursor Agent, v0, vercel[bot]) |
| gitleaks                                                        | 11, the same synthetic test canaries as above                                                                        |
| TruffleHog                                                      | 3 unverified, the same known false positives (excluded in CI)                                                        |
| Pattern scan                                                    | only the "Keep" rows above, and this report's own descriptions                                                       |
| `threat-model:status --release`                                 | 129 rows, 127 closed, 2 accepted, 0 open, 0 deferred                                                                 |

**Owner decision, 2026-11-28 (after the rewrite):** the owner's personal address may appear on new commits. The two merge commits GitHub made for #1 and #2 in this repository carry it (GitHub's web merge uses the account's commit email), and so may later commits. The rewritten history before them is unchanged. Internal ids, the deployment address and the company name are still clean.

**Publishing (gate 2):** the original repository was renamed `Persona-Studio-Legacy` and stays private, with its issues, PRs and comments. The rewritten `main` alone was pushed to a new `decision-crafters/Persona-Studio`. Gate 3 makes that repository public.

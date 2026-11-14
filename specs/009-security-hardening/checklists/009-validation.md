# 009 validation (S-V1–S-V11, T079)

**Date** 2026-11-14 · **Commit** `7d410c7` (main) · **By** Claude Code, for the owner

The manual rows ran on a local production build (`pnpm build && pnpm start`):

- the mock model and an embedded database in a scratch folder;
- a test-only owner and the fake MCP server;
- two freshly generated throwaway `APP_ENCRYPTION_KEY` values. They were never printed or committed, and were deleted afterwards.

No real deployment, key or account was used.

## Results

| Row   | Proves                                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Result                      |
| ----- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| S-V1  | Threat-model controls                         | `pnpm test:unit`: 286 passed; `pnpm test:integration`: 392 passed (on this commit)                                                                                                                                                                                                                                                                                                                                                                             | pass                        |
| S-V2  | Approve / decline / error / limits end to end | `pnpm test:e2e` passed in CI run 43639676372 (`7d410c7`)                                                                                                                                                                                                                                                                                                                                                                                                       | pass                        |
| S-V3  | No secrets in the tree or the PR diff         | CI `secrets-scan` passed in Security run 43639676481 (`7d410c7`)                                                                                                                                                                                                                                                                                                                                                                                               | pass                        |
| S-V4  | Dependency licences                           | CI `licence-check` passed in Security run 43639676481                                                                                                                                                                                                                                                                                                                                                                                                          | pass                        |
| S-V5  | Key rotation (SC-007)                         | See "S-V5 detail" below                                                                                                                                                                                                                                                                                                                                                                                                                                        | pass                        |
| S-V6  | Refusals read plainly                         | Renamed binary uploaded as `.pdf`: "Failed · This file doesn't look like a PDF." Tool source at `https://10.0.0.5/mcp`: "Tool sources must be on a public address, not a private or internal one." **Chat limit** (`RATE_LIMIT_CHAT_PER_10_MIN=3`): the 4th message showed ~~"The response failed. Try again."~~. **Rechecked after #80 (2026-11-14):** the 4th message shows "You've hit the limit for replies. Try again in 7 min." See "S-V6 defect" below. | pass (after #80)            |
| S-V7  | Removal checks (SC-002)                       | 74 rows are closed. 72 have entries in `reviews/removal-checks.md`, including SR1–SR14. L4 (`SECURITY.md`) and L5 (synthetic-data labels) close on documents, not tests (T073, T071), so they have no test to fail. Checked by inspection on this commit: `SECURITY.md` names GitHub private vulnerability reporting, and `lib/mock-data.ts` marks the demo data synthetic, with the UI's "Sample" label (009 L5).                                             | pass (L4, L5 by inspection) |
| S-V8  | Full-history scan (FR-022)                    | TruffleHog full-history scan on every push to main; passed in Security run 43639676481 (`7d410c7`)                                                                                                                                                                                                                                                                                                                                                             | pass                        |
| S-V9  | Inventory complete                            | `pnpm release:inventory`: 563 files, 201 commits. The committed inventory was out of date (381 files), so this PR includes the regenerated file. Every tracked path now has a disposition. History: 3 commits contain a `*.vercel.app` address (50138b8, 2358638, 1800897); the tree contains none (row L2).                                                                                                                                                   | pass (after regeneration)   |
| S-V10 | Write-tool gate (SC-009)                      | R11's review is recorded and `WRITE_TOOLS_REVIEWED = true`, so the "before the review record" state no longer exists live. Covered by `tests/unit/mcp-policy.test.ts`: before review, only off is offered; after it, needs-approval or off, never automatic.                                                                                                                                                                                                   | pass (by test)              |
| S-V11 | Release decision (SC-001)                     | `pnpm threat-model:status`: 77 rows, 74 closed, 2 accepted, **1 open (L2)**. L2 needs the git-history scrub, which waits on Q10.                                                                                                                                                                                                                                                                                                                               | **blocked (L2, Q10)**       |

### S-V5 detail

1. The tool source "Fake notes" was added with an auth header while the server ran on key A.
2. `pnpm secrets:rotate --dry-run` (new key B, previous key A): `checked=1 would_rotate=1`.
3. A real run, stopped early with Ctrl-C: exit 130.
4. The rerun: `rotated=1 remaining_on_previous=0`.
5. With **key B only**, "Test connection" said **Connected**.
6. With **key A only**, it said **Can't connect**: the old key alone can no longer read the header.

With a single stored secret, the Ctrl-C landed before any row was written. So "stopped mid-rotation" wasn't truly exercised; rerunning after an interruption was. Row-by-row rotation is covered by the `secrets-rotate` integration tests.

### S-V6 defect

The server is correct. `lib/server/chat/handle-chat.ts` returns `429 rate_limited` with the contract message ("You've hit the limit for {action}. Try again in {minutes} min.", `contracts/security-checks.md`).

The chat screen drops it. `lib/chat/use-persona-chat.ts` maps only `provider_not_configured` and `unauthorized` to their own text, and shows every other error as "The response failed. Try again." ~~A fix with a test follows in its own PR. S-V6 passes once it merges.~~

**Fixed in #80 (merged 2026-11-14).** `lib/chat/chat-error.ts` reads the route's error by its code and shows the server's limit sentence when it is the contract's exact wording; 9 unit tests, including every limit message the server can send. The same scenario rerun on a local production build of #80 (`RATE_LIMIT_CHAT_PER_10_MIN=3`) showed "You've hit the limit for replies. Try again in 7 min." on the 4th message. The owner may also check it in production by temporarily lowering the same variable.

The other two refusals read plainly. Their wording differs from the contract's table, because they come from the ingestion byte check and the tool-source guard, not the upload-type and outbound-address rows.

## Sign-off

| Field    | Value                                                                      |
| -------- | -------------------------------------------------------------------------- |
| Result   | 10 pass (S-V6 after #80); S-V11 blocked by L2                              |
| Next     | T081 (`threat-model:status` exits 0) once Q10's history decision closes L2 |
| Decision | Owner                                                                      |

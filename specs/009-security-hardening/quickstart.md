# Quickstart: validating 009 (security hardening and release readiness)

Each row below proves one part of the spec. Automated checks run in CI. The manual rows are
recorded in `checklists/009-validation.md` with the date and commit.

## Prerequisites

- A clone at the commit under review, `npx -y pnpm@12.3.4 install --frozen-lockfile`.
- Unit and integration tests need no `.env.local` (PGlite, mock model).
- For S-V5 and S-V6: a dev server with a throwaway database, `pnpm mcp:fake`, and two
  generated `APP_ENCRYPTION_KEY` values. Never print or commit their values.

## Automated (CI)

| ID   | Proves                                        | Command                                   | Expected               |
| ---- | --------------------------------------------- | ----------------------------------------- | ---------------------- |
| S-V1 | Threat-model controls (all rows with tests)   | `pnpm test:unit && pnpm test:integration` | all pass               |
| S-V2 | Approve / decline / error / limits end to end | `pnpm test:e2e`                           | all pass               |
| S-V3 | No secrets in the tree or the PR diff         | CI `secrets-scan`                         | zero unlisted findings |
| S-V4 | Dependency licences                           | CI `licence-check`                        | zero flagged licences  |

## Manual

| ID    | Proves                     | Steps                                                                                                                                          | Expected                                                                                                          |
| ----- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| S-V5  | Key rotation (SC-007)      | Add a tool source with a header; rotate per [contracts/key-rotation.md](./contracts/key-rotation.md); stop the command midway once, then rerun | Tool source still connects; `remaining_on_previous=0`; the old key alone can't read the secret                    |
| S-V6  | Refusals read plainly      | Upload a renamed binary as `.pdf`; add a tool source at a private address; hit the chat limit with a low env value                             | Each shows the message in [contracts/security-checks.md](./contracts/security-checks.md), with no internal detail |
| S-V7  | Removal checks (SC-002)    | For each row closed in the threat model, disable its control locally and run its test                                                          | The test fails; the entry is logged in `reviews/removal-checks.md`; the change isn't committed                    |
| S-V8  | Full-history scan (FR-022) | Run the secrets scan over the full history (manual CI run)                                                                                     | Findings resolved in `release/inventory.md`                                                                       |
| S-V9  | Inventory complete         | Compare `git ls-files` with `release/inventory.md`                                                                                             | Every tracked path has a disposition                                                                              |
| S-V10 | Write-tool gate (SC-009)   | Before the review record: try to enable a write tool in the Tools tab                                                                          | Refused, naming the missing review                                                                                |
| S-V11 | Release decision (SC-001)  | Read `threat-model.md`                                                                                                                         | No `open` rows; every accepted row is signed                                                                      |

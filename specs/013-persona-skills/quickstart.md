# Quickstart: Persona Skills with Sandboxed Execution (013)

How to prove Skills work end to end. Contracts: [server-actions.md](./contracts/server-actions.md), [http-routes.md](./contracts/http-routes.md), [sandbox.md](./contracts/sandbox.md), [github-tools.md](./contracts/github-tools.md). Tables: [data-model.md](./data-model.md).

## Prerequisites

- Persona Studio 001, 009, and 010 are on `main`. 011 Artifacts may be implemented or not; chat file delivery must work either way.
- `pnpm 12.3.4`, Node 24 (22+ locally).
- `@vercel/sandbox` is added only after the owner's install approval (Q18 default).
- Automated tests use `FAKE_SKILL_SANDBOX=1` and, for issue drafts, `FAKE_MCP_GITHUB_ISSUES=1`. No live provider key is required for A1–A8.

## Automated checks

```bash
npx -y pnpm@12.3.4 typecheck && npx -y pnpm@12.3.4 lint
npx -y pnpm@12.3.4 test:unit
npx -y pnpm@12.3.4 test:integration
npx -y pnpm@12.3.4 test:e2e   # A1–A8 with AI_PROVIDER=mock, FAKE_SKILL_SANDBOX=1, axe
```

## End-to-end validation (fake sandbox: A1–A8)

| #   | Requirement     | Steps                                                                                                                     | Expected                                                                                                                                   |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | US1, FR-003/004 | Import a synthetic valid ZIP skill; decline one install card; approve another; enable it for persona A only               | Declined import stores nothing; approved pin is stored; persona B does not see the skill                                                   |
| A2  | US1, FR-001     | Attempt imports with a missing SKILL.md, an illegal name, a name/directory mismatch, and a zip path that escapes the root | Each is refused; nothing is stored                                                                                                         |
| A3  | US2, FR-002     | Chat with an instruction-only synthetic skill enabled                                                                     | Catalog has name+description only at turn start; full body loads on activation; no sandbox starts                                          |
| A4  | US3, FR-005/008 | Trigger `run_skill_command` on a script skill; decline the first-code-run card; retry and approve; run again              | Decline starts no sandbox; approve returns stdout and a file; second run of the same pin skips the first-run card; env has no secrets      |
| A5  | US3, FR-006/010 | Approve a command that exceeds the timeout (fake)                                                                         | Run is `failed` or `stopped`; `stop()` was called; no sandbox remains                                                                      |
| A6  | US4, FR-013     | Fail a run; prepare an issue draft; decline once; approve once with fake GitHub MCP                                       | Decline files nothing; approve makes exactly one create-issue call; body has no secrets                                                    |
| A7  | US5, FR-011/012 | Download a run file; if Q19 default is on, Save to Artifacts once                                                         | Download headers are attachment + nosniff + no-store; artifact (if enabled) has `origin = skill_run` and skill metadata; no auto-duplicate |
| A8  | FR-016, D3      | Delete the skill (and, separately, the persona) after a run that wrote files                                              | Rows vanish; Blob paths are deleted or queued in `pending_file_deletions` and clear on the next drain                                      |

## Live checks (owner project, L1–L5)

These use a real Vercel Sandbox (or the chosen provider) and, for L4, a connected GitHub write source. Pull third-party skills at the pinned commit; do not vendor them unless the license check allows it. Use only synthetic inputs.

| #   | What to verify         | Steps                                                                                                                                                              | Expected                                                                                                       |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| L1  | License check          | Record the license of `xlsx` and `docx` at `github.com/anthropics/skills@e4bb5d96` (README at that commit states Apache-2.0) before any copy into a test workspace | Written license note; skip bundling if the license is unclear or forbids it                                    |
| L2  | AnimSpec dogfood       | Install an AnimSpec skill wrapping public `animspec`; run the same spec, signal, and seed twice on the same sandbox image and architecture                         | Frame hashes match (pass); a deliberate content change fails the check; image and arch are recorded on the run |
| L3  | xlsx dogfood           | After L1, run `skills/xlsx` at `e4bb5d96` with a synthetic workbook that needs recalc                                                                              | Workbook out; LibreOffice headless recalc reports formula errors by count                                      |
| L4  | docx + network off     | After L1, run `skills/docx` at `e4bb5d96` with `network_mode = deny_all`                                                                                           | A synthetic document is produced; the run has no egress                                                        |
| L5  | Issue draft (optional) | On a failed live run, file a draft issue to a throwaway public test repository with a connected GitHub write source                                                | One issue, sanitized body, card required; delete the test issue afterwards                                     |

## Network-off default

Unless the owner has approved a declared allow-list for that pin, every live run uses deny-all. L4 is the network-policy gate.

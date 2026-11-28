# Implementation Plan: One-click deploy

**Branch**: `spec/018-one-click-deploy` | **Date**: 2026-11-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/018-one-click-deploy/spec.md`

## Summary

The Deploy with Vercel button becomes a one-click deploy. Its address, built in one place (`lib/repo-url.ts` `deployUrl()`) and checked against the README by a test, tells Vercel to:

- create a Neon Postgres database (Marketplace `neon`/`neon`) and a private Blob store;
- ask for `OLLAMA_API_KEY`, `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY` and `OWNER_EMAIL`, with a description and a link to a new deploy-guide section.

The README states the prerequisites, including the Pro plan (FR-010).

A timed deploy after the repository goes public records SC-011 and settles two questions only a real deploy can answer:

- whether the button-created Blob store connects the upload webhook key;
- what happens on Hobby.

The 2026-11-08 attempt (`specs/001…/checklists/r6-release-check.md`) didn't meet SC-011, for two reasons since fixed:

- a CLI-created project got the "Other" preset, now fixed by `"framework": "nextjs"` in `vercel.json`;
- a CLI-created Blob store lacked the webhook key, so the app now shows a setup message and the README explains the Storage tab.

## Technical Context

**Language/Version**: TypeScript 5, Node.js 24 (as the app).

**Primary Dependencies**: no new dependencies. Vercel's Deploy Button URL parameters: `repository-url`, `project-name`, `repository-name`, `stores`, `env`, `envDescription` and `envLink` ([research.md](./research.md) R1).

**Storage**: none new. The button provisions the database and Blob store the app already uses; the build applies migrations (`node scripts/migrate.mjs && next build`).

**Testing**:

- **Unit:** `tests/unit/repo-url.test.ts` covers the button URL: its parameters, decoded `stores` and `env`, and no prefilled values. A new check confirms that the README's button link equals `deployUrl()` for the public repository.
- **Manual and timed:** the deploy itself (quickstart Q1–Q6).

**Target Platform**: Vercel (Pro plan), and the GitHub README.

**Project Type**: docs plus one shared helper in the existing Next.js app.

**Performance Goals**: SC-001: from the button to a first cited answer in under 15 minutes.

**Constraints**:

- no secret in the URL (FR-007);
- the button works only once the repository is public (FR-008);
- the README is static Markdown, so it can't call the helper. A test keeps the two identical.

**Scale/Scope**:

- one URL helper;
- the README deploy section and the landing page (016's `LandingDeploy`, which already uses `deployUrl()`);
- one deploy-guide section;
- one checklist record.

## Constitution Check

_GATE: passes before Phase 0; re-checked after Phase 1._

| Principle                                  | How the plan meets it                                                                                                                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Independent open source governance      | The public engine deploys from the public repository alone, with no private service.                                                                                                               |
| II. Solo-user-first simplicity             | Directly served: "the one-click Deploy to Vercel path MUST keep working with the minimum set of secrets". The button asks for 4 values and provisions the rest; optional features aren't prompted. |
| III. Grounded by default                   | Unchanged. The first-answer check confirms a cited answer.                                                                                                                                         |
| IV. The user approves every lasting change | Unchanged.                                                                                                                                                                                         |
| V. Privacy boundary                        | No secret is in the URL or the docs. `OWNER_EMAIL` limits first-run setup on a public URL to the deployer.                                                                                         |
| VI. Provider-agnostic models               | Ollama Cloud is the default (one key). Other providers stay documented and optional.                                                                                                               |
| VII. Serverless-friendly, durable state    | Uses the Marketplace database and Blob store the app already targets; migrations run in the build.                                                                                                 |
| VIII. Accessible by default                | Docs only, plus a link.                                                                                                                                                                            |
| IX. Tested behaviour at trust boundaries   | The URL helper is unit-tested, including that no value is prefilled; the README and the helper are checked to match.                                                                               |

**Result**: passes. No violations, so Complexity Tracking stays empty.

**Re-check after Phase 1**: passes. The design adds no runtime code path; it changes a link, docs and a record.

## Project Structure

### Documentation (this feature)

```text
specs/018-one-click-deploy/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R6
├── data-model.md        # the button URL, the guide section, the deploy record
├── quickstart.md        # Q1–Q6: the timed deploy
├── contracts/
│   └── deploy-button.md # the exact URL parameters
└── checklists/requirements.md
```

### Source Code (repository root)

```text
lib/repo-url.ts                   # deployUrl(): the full one-click URL (stores, env, envDescription, envLink)
tests/unit/repo-url.test.ts       # URL parameters; the README button equals deployUrl()
README.md                         # deploy section: prerequisites (Pro plan, 4 values), the new button
docs/deploy.md                    # new "Deploy with the button" section (the envLink target)
specs/001-grounded-persona-chat/checklists/r6-release-check.md   # the timed deploy record (SC-011)
```

**Structure decision:** one helper builds the URL for both the landing page and the README test, so the two can't drift. Every other change is documentation.

**PR slices**:

- **PR1** (before going public): the helper, the tests, the README section and the guide section.
- **PR2** (after gate 3, the repository public): the timed deploy, then the record, the guide fixes it calls for, and the roadmap (R12: T115 and SC-011).

## Complexity Tracking

No constitution violations to justify.

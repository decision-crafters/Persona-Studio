# R6 release check (001 T117; quickstart V1–V16, SC-011)

**Base**: `main` at the commit that merges R6 PR 5. **Who**: the owner, with Claude Code.
**Status**: automated evidence recorded below; the live session (a fresh Vercel deploy) is
**pending**.

Each quickstart check is covered by automated tests that run in CI on every PR. The live
session confirms the same behaviour on a real deployment with a real model, and times the
deploy (SC-011). Record each live result in the last column as **pass**, **fail** (with a
note), or **n/a** (with the reason).

## Quickstart V1–V16

| Check  | What it proves                                                                                    | Automated evidence (CI)                                                                            | Live result                          |
| ------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------ |
| V1     | One owner; sign-up refused; no data without a session (FR-029, SC-013)                            | `tests/integration/auth-owner.test.ts`, `route-sweep.test.ts`, `tests/e2e/security.spec.ts`        | pending                              |
| V2     | Quick create, distinct avatar and accent (US1, FR-001)                                            | `tests/e2e/persona-portability.spec.ts`, `a11y.spec.ts` (keyboard)                                 | pending                              |
| V3     | Upload → Queued → Processing → Ready (FR-007/008)                                                 | `tests/e2e/grounded-chat.spec.ts`, `tests/integration/ingestion.test.ts`                           | pending                              |
| V4     | Cited answer that opens the passage (FR-010/011)                                                  | `grounded-chat.spec.ts`, `tests/integration/chat-grounded.test.ts`                                 | pending                              |
| V5     | Honest "not in my sources" answer, marked not grounded (FR-012, SC-003)                           | `chat-grounded.test.ts` ("marks an uncovered question grounded:false")                             | pending (real model)                 |
| V6     | A conversation URL reopens it exactly (US2, SC-009)                                               | `tests/e2e/restore.spec.ts`                                                                        | pending                              |
| V7     | A removed source's citation still opens its captured passage (FR-014)                             | `tests/integration/citation-snapshot.test.ts`, `removed-source-retrieval.test.ts`                  | pending                              |
| V8     | No persona sees another's knowledge (US5, SC-005)                                                 | `tests/integration/retrieval-isolation.test.ts`, `memory-isolation.test.ts`                        | pending                              |
| V9     | A workspace link (Notion…) is refused with the tool-source hint                                   | `tests/unit/ssrf.test.ts` ("refuses workspace hosts")                                              | pending                              |
| V10-R3 | Add an MCP server; tools classified; credential masked (US3)                                      | `tests/e2e/tools.spec.ts`                                                                          | pending (real MCP server, read-only) |
| V11-R3 | Every call shows a card; decline runs 0 times, approve once; a tool error is shown (C-11, SC-004) | `tests/e2e/tools-approvals.spec.ts`, `tests/integration/chat-tools.test.ts`, `write-tools.test.ts` | pending                              |
| V12    | A stated preference becomes a memory proposal; accept, apply, delete (US4, SC-012)                | `tests/e2e/memory.spec.ts`                                                                         | pending (real model)                 |
| V13    | Export, delete, re-import through the review (US5, FR-006)                                        | `persona-portability.spec.ts`, `tests/integration/persona-portability.test.ts`                     | pending                              |
| V14    | A missing model key shows a clear message (FR-031)                                                | `chat-grounded.test.ts` ("returns 424 when no provider is configured"), `settings.test.ts`         | pending (Settings shows "Not set")   |
| V15    | Zero serious or critical axe violations; keyboard-only pass (SC-010)                              | `tests/e2e/a11y.spec.ts` (desktop and 360 px)                                                      | pending (screen reader spot check)   |
| V16    | Keyword-only retrieval still cites (`EMBEDDING_MODEL=none`)                                       | All integration and e2e runs use `EMBEDDING_MODEL=none`                                            | pending                              |

V10 and V11 (the original wording, with "Automatic") are superseded by V10-R3 and V11-R3:
every call needs approval since R3 (C-11).

## Deploy check (SC-011): target under 15 minutes

The README's Deploy with Vercel button works once the repository is public (Q10). Until
then, import the repository from the Vercel dashboard; it's the same flow without the
pre-filled form.

1. Start a timer. In Vercel, **Add New → Project → Import** `decision-crafters/Persona-Studio`.
2. Set `OLLAMA_API_KEY`, `BETTER_AUTH_SECRET` (`openssl rand -base64 32`),
   `APP_ENCRYPTION_KEY` (32 random bytes, base64) and `OWNER_EMAIL`. The owner enters
   keys; they are never pasted into chat.
3. Add Neon (Marketplace) and a private Blob store; deploy.
4. Open the deployment, complete V1 (setup), V3 (upload the fixture) and V4 (first cited
   answer). Stop the timer.

| Step                        | Time    | Notes |
| --------------------------- | ------- | ----- |
| Import → first deploy ready | pending |       |
| First cited answer          | pending |       |
| **Total** (target < 15 min) | pending |       |

## 010 real-provider check (debrief F2)

On the same deployment (stable URL), with one public OAuth-only MCP server that supports
automatic registration:

1. Tools → Add server → **Sign in with …** → approve → back on the Tools tab, Connected,
   every tool Off.
2. Set one read tool to Needs approval; ask a question that uses it; approve the card.
3. **Sign out**; confirm in the provider's settings that the app's access is gone.

| Step                             | Result  | Notes |
| -------------------------------- | ------- | ----- |
| Sign in and tools listed         | pending |       |
| Approved call ran once           | pending |       |
| Sign-out revoked at the provider | pending |       |

## Sign-off

| Field             | Value   |
| ----------------- | ------- |
| Live session date | pending |
| Result            | pending |
| Follow-ups        | pending |

When every row has a result, R6 can be debriefed (`/speckit-roadmap-debrief`), and 010 can
move to `verified` if its three rows pass.

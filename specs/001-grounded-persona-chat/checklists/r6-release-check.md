# R6 release check (001 T117; quickstart V1–V16, SC-011)

**Base**: `main` at the commit that merges R6 PR 5. **Who**: the owner, with Claude Code.
**Status**: live deploy check run 2026-11-08 on a throwaway project (deleted afterwards).
SC-011 not met as run; see the deploy check.

Each quickstart check is covered by automated tests that run in CI on every PR. The live
session confirms the same behaviour on a real deployment with a real model, and times the
deploy (SC-011). Record each live result in the last column as **pass**, **fail** (with a
note), or **n/a** (with the reason).

## Quickstart V1–V16

| Check  | What it proves                                                                                    | Automated evidence (CI)                                                                            | Live result                                                           |
| ------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| V1     | One owner; sign-up refused; no data without a session (FR-029, SC-013)                            | `tests/integration/auth-owner.test.ts`, `route-sweep.test.ts`, `tests/e2e/security.spec.ts`        | partial (owner setup and sign-in only; sign-up refusal not run live)  |
| V2     | Quick create, distinct avatar and accent (US1, FR-001)                                            | `tests/e2e/persona-portability.spec.ts`, `a11y.spec.ts` (keyboard)                                 | pass (Quick create "Wren")                                            |
| V3     | Upload → Queued → Processing → Ready (FR-007/008)                                                 | `tests/e2e/grounded-chat.spec.ts`, `tests/integration/ingestion.test.ts`                           | pass (lighthouse.txt → Ready, 1 passage) after the Blob fix below     |
| V4     | Cited answer that opens the passage (FR-010/011)                                                  | `grounded-chat.spec.ts`, `tests/integration/chat-grounded.test.ts`                                 | pass ("relit in 1923 [1]", grounded in 1 source, ollama:gpt-oss:120b) |
| V5     | Honest "not in my sources" answer, marked not grounded (FR-012, SC-003)                           | `chat-grounded.test.ts` ("marks an uncovered question grounded:false")                             | pass (real model: "sources don't include…", marked not grounded)      |
| V6     | A conversation URL reopens it exactly (US2, SC-009)                                               | `tests/e2e/restore.spec.ts`                                                                        | pass (reloading the conversation URL restored both turns)             |
| V7     | A removed source's citation still opens its captured passage (FR-014)                             | `tests/integration/citation-snapshot.test.ts`, `removed-source-retrieval.test.ts`                  | not run live (CI evidence only)                                       |
| V8     | No persona sees another's knowledge (US5, SC-005)                                                 | `tests/integration/retrieval-isolation.test.ts`, `memory-isolation.test.ts`                        | not run live (CI evidence only)                                       |
| V9     | A workspace link (Notion…) is refused with the tool-source hint                                   | `tests/unit/ssrf.test.ts` ("refuses workspace hosts")                                              | not run live (CI evidence only)                                       |
| V10-R3 | Add an MCP server; tools classified; credential masked (US3)                                      | `tests/e2e/tools.spec.ts`                                                                          | not run live (CI evidence only)                                       |
| V11-R3 | Every call shows a card; decline runs 0 times, approve once; a tool error is shown (C-11, SC-004) | `tests/e2e/tools-approvals.spec.ts`, `tests/integration/chat-tools.test.ts`, `write-tools.test.ts` | not run live (CI evidence only)                                       |
| V12    | A stated preference becomes a memory proposal; accept, apply, delete (US4, SC-012)                | `tests/e2e/memory.spec.ts`                                                                         | not run live (CI evidence only)                                       |
| V13    | Export, delete, re-import through the review (US5, FR-006)                                        | `persona-portability.spec.ts`, `tests/integration/persona-portability.test.ts`                     | not run live (CI evidence only)                                       |
| V14    | A missing model key shows a clear message (FR-031)                                                | `chat-grounded.test.ts` ("returns 424 when no provider is configured"), `settings.test.ts`         | not run live (CI evidence only)                                       |
| V15    | Zero serious or critical axe violations; keyboard-only pass (SC-010)                              | `tests/e2e/a11y.spec.ts` (desktop and 360 px)                                                      | not run live (CI evidence only)                                       |
| V16    | Keyword-only retrieval still cites (`EMBEDDING_MODEL=none`)                                       | All integration and e2e runs use `EMBEDDING_MODEL=none`                                            | pass (live health reported `embeddings: none`; keyword search cited)  |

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

| Step                        | Time        | Notes                                                                                                 |
| --------------------------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| Import → first deploy ready | 4 min 35 s  | 2 min 51 s to the first build, which served 404s (preset "Other"); fixed redeploy ready at 4 min 35 s |
| First cited answer          | 91 min 36 s | Includes waiting for the owner (key, setup, sign-in) and the Blob fix                                 |
| **Total** (target < 15 min) | not met     | Not a fair run of the documented flow: see notes                                                      |

Notes (2026-11-08, project created with the Vercel CLI rather than the dashboard import):

1. **Framework preset.** A CLI-created project gets the "Other" preset, and the app
   served 404 everywhere until the preset was set to Next.js. Follow-up: add
   `"framework": "nextjs"` to `vercel.json` so any import path works.
2. **Blob webhook key.** `vercel blob create-store --access private` connects only
   `BLOB_READ_WRITE_TOKEN`; uploads then fail with "Missing webhook public key". A private
   store created and connected from the dashboard (Storage tab) adds `BLOB_STORE_ID` and
   `BLOB_WEBHOOK_PUBLIC_KEY`, and uploads work. Follow-up: say so in the README and the
   deploy steps, and show a clear setup message when the key is missing.
3. Re-time with the dashboard import or the Deploy button (R12, once Q10 is decided).

## 010 real-provider check (debrief F2)

On the owner's deployment (the stable URL; the deploy-check project was deleted), with one public
OAuth-only MCP server that supports
automatic registration:

1. Tools → Add server → **Sign in with …** → approve → back on the Tools tab, Connected,
   every tool Off.
2. Set one read tool to Needs approval; ask a question that uses it; approve the card.
3. **Sign out**; confirm in the provider's settings that the app's access is gone.

| Step                             | Result           | Notes                                                                                                                                                                                                                                                                                                                 |
| -------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in and tools listed         | pass             | Notion (`https://mcp.notion.com/mcp`): the app detected the sign-in, registered itself, owner approved at Notion; Connected, every tool Off and classified Read or Write                                                                                                                                              |
| Approved call ran once           | pass             | `notion-search` set to Needs approval; one card with the full request; owner approved; "completed"; answer cited the tool result                                                                                                                                                                                      |
| Sign-out revoked at the provider | accepted (owner) | App showed "Access was revoked at mcp.notion.com" and deleted its tokens, but Notion's developers page (Connections) still listed "Persona Studio" (first connected and last used 2026-11-08); the owner removed it there. Accepted by the owner 2026-11-08 as "app side verified; provider behaviour not observable" |

Session 2026-11-08 on the owner's deployment, persona "OAuth Check 010". Findings:

1. ~~After the Notion consent, the browser landed on the persona's chat.~~ Not a bug: the
   production logs show the callback (303 at 16:51:36 UTC) followed by the Tools tab
   (16:51:38); the chat was opened separately at 16:53:21.
2. After approving the card, the user message's time changed from 11:56 to 11:59, so it
   read as later than the reply. Fixed in the 010 follow-up PR: a sent message carries its
   own time (unit test, plus an e2e check that the time doesn't move on approval).
3. Row 3: whether Notion keeps the connection entry after a successful revocation (the app
   only learns that the revocation request was accepted) needs a check against Notion's
   docs or a second session that tries the old refresh token. Notion's admin docs treat tokens and the connection record separately, and its revocation endpoint is its token endpoint (RFC 7009 answers 200 either way), so it can't be observed. Owner decision 2026-11-08: accept; 010 moves to `verified` (ROADMAP 1.11.1).

## Sign-off

| Field             | Value                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Live session date | 2026-11-08 (deploy check and 010 check)                                                                                  |
| Result            | Core flow passes live (V2–V6, V16; V1 partial); owner accepted CI evidence for V7–V15; SC-011 moved to R12; 010 verified |
| Follow-ups        | Done: #50 (framework preset, Blob setup), #51 (message time on approval). Open: the timed deploy in R12                  |

When every row has a result, R6 can be debriefed (`/speckit-roadmap-debrief`), and 010 can
move to `verified` if its three rows pass.

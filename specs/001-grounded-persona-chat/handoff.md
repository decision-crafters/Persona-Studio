# Handoff packet: 001 Grounded persona chat

This is the one file a receiving agent trusts. If anything in the repo disagrees with it,
**STOP and report**; don't guess. Only committed files cross a handoff. A decision that
isn't in `spec.md`, `plan.md`, `tasks.md`, the roadmap (`.specify/memory/roadmap.md`) or this packet doesn't exist for
the next agent.

## 1. Pins

| Field                  | Value                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Git branch             | start R5 on a new branch from `main`, for example `git switch -c r5-setup-portability origin/main`                  |
| Base                   | `main` at `fd35504` (PR #18, R4 refusal fix), plus at most this packet's refresh and ROADMAP.md 1.5.1               |
| Packet commit's parent | see `git log -1 --format=%H -- specs/001-grounded-persona-chat/handoff.md`                                          |
| Feature directory      | `specs/001-grounded-persona-chat` (this is a folder, not a git branch, even though `spec.md` says "Feature Branch") |
| Roadmap stage done     | R4 (US4), verified live 2026-11-06 (`checklists/r4-live-check.md`)                                                  |
| Next stage             | **R5 (US5)**, then R6, then R12 (see §4 order of work); 010 is implemented                                          |

Check the pin before you do anything:

```bash
git fetch origin
git merge-base --is-ancestor fd35504 origin/main && echo "base ok"
git diff --stat fd35504 origin/main         # empty, or only this handoff.md, ROADMAP.md and files under specs/
git status --short                          # must be empty
```

## 2. Setup

```bash
git switch -c r5-setup-portability origin/main
export SPECIFY_FEATURE_DIRECTORY=specs/001-grounded-persona-chat
export SPECIFY_FEATURE_NO_PERSIST=1         # don't rewrite .specify/feature.json
npx -y pnpm@12.3.4 install --frozen-lockfile
```

- **pnpm version.** The project pins `pnpm@12.3.4`. An older global pnpm (9.x) fails with
  `packages field missing or empty`. Use `npx -y pnpm@12.3.4 <script>` or
  `corepack enable`. For `test:e2e`, Playwright's web server calls `pnpm` from `PATH`, so
  put a pnpm 12 shim first on `PATH`.
- **Node.** CI uses Node 24. Node 22 works locally.
- **Environment.** Unit and integration tests need no `.env.local`; they use embedded
  PGlite and a mock model. E2E sets its own env in `playwright.config.ts`
  (`AI_PROVIDER=mock`). A real dev server needs keys from `.env.example`, by name only:
  `OLLAMA_API_KEY`, `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY`, plus `DATABASE_URL` or
  `PGLITE_DIR`. **Never print or commit values.**

## 3. Preflight baseline (fresh receiver)

Run all of these. Each must match, or STOP.

| Command                               | Expected                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `npx -y pnpm@12.3.4 format:check`     | all files pass                                                                                                 |
| `npx -y pnpm@12.3.4 typecheck`        | no errors                                                                                                      |
| `npx -y pnpm@12.3.4 lint`             | 0 errors (2 existing warnings in `components/room-chat.tsx`)                                                   |
| `npx -y pnpm@12.3.4 test:unit`        | 18 files, 114 passed                                                                                           |
| `npx -y pnpm@12.3.4 test:integration` | 15 files, 76 passed                                                                                            |
| `npx -y pnpm@12.3.4 test:e2e`         | 6 passed, 6 skipped (mobile skips by design); needs a pnpm 12 shim on `PATH` and `playwright install chromium` |

Then append one line to the Log below: date, agent, pin, "baseline matches".

## 4. Order of work (ROADMAP.md 1.5.1) and owned work

The first public release is R0–R6 plus R11 (write tools) and R12 (release gate); rooms,
research and books come after it (Q9, owner decision 2026-11-06). Work in this order:

1. ~~**R4 live check.**~~ Done 2026-11-06: R4 is verified (rerun after PR #18; three
   non-blocking follow-ups recorded under R6 in ROADMAP.md).
2. ~~**Preview deploy failure.**~~ Done 2026-11-07: the cause was outside the repo (the Neon
   free plan's branch limit was full of preview branches from merged PRs). It was fixed in the
   Vercel and Neon settings (ROADMAP.md 1.5.2, R4 F6).
3. **Spec 009** (`specs/009-security-hardening`): specced 2026-11-07 (spec, plan, threat
   model, 88 tasks). Reviewed by the owner on 2026-11-07 (PR #20): `undici` approved at an
   exact version, D4 accepted, I4 accepted once P1–P3 and I2 are closed, and six rows added
   (T082–T088). Implement it with `SPECIFY_FEATURE_DIRECTORY=specs/009-security-hardening`,
   starting with Phase 2 (T082 moves the mock model first) and the US1 removal checks. It
   gates R11 and R12.
4. ~~**Spec 010**~~ **implemented 2026-11-07** (PRs #35–#40; ROADMAP.md 1.8.3). Was:
   (`specs/010-oauth-tool-sources`, OAuth sign-in for tool sources): **next,
   owner decision 2026-11-07**, so the R12 guide can list OAuth servers as supported at
   release. Six PRs per `tasks.md` (PR 1 foundation: T001–T013). Every PR needs the
   owner's recorded comment review (Q14). Implement with
   `SPECIFY_FEATURE_DIRECTORY=specs/010-oauth-tool-sources`.
5. **R5** (below), then **R6**, then **R12**. (R11 is done.)

The public repo gets generic MCP support plus **example docs** for connecting popular
official MCP servers (GitHub, Notion, Google Drive, Tavily) in R12's "Connecting MCP servers"
guide (Q12 revised 2026-11-07). The owner's own setups, accounts, tokens and private prompts
belong to the private fork (R13); never add those, or service presets in code, here.

**Open owner decisions (don't act on these until ROADMAP.md records an answer):** Q10
(fresh public repo vs. making this one public), Q11 (private fork model), Q13 (public
repository home), Q14 (does an owner merge count as the non-author review), C-13
(public/private boundary). Q10, Q11, Q14 and C-13 have a recommendation awaiting the owner.
Until Q14 is answered, ask the owner for an explicit PR review on approval, memory or
tool-execution changes.

### Owned work: R5 (US5) — quick setup, import/export, versions, hard delete

Tasks **T098, T099, T118, T120** (tests, write first, must fail) then **T100–T104, T121**
in `tasks.md` Phase 7. Run `/speckit-roadmap-brief` first: the R5 roadmap entry has exit
evidence only (no scope in/out yet), so the brief should record scope before building.

What already exists, so you extend rather than rebuild:

- Every persona child table cascades from `personas` (`lib/server/db/schema.ts`), and
  `deletePersonaRow` exists in `lib/server/repos/personas.ts`; T101 adds the confirm-name
  check and Blob cleanup after commit (`lib/server/blob.ts`).
- `persona_versions` exists, with `listPersonaVersionRows` in the same repo; T121 adds the
  read-time change summary.
- Memory rows (R4) are soft-deleted to `deleted` and keep their text (C-12(c)); a hard
  persona delete removes them through the cascade. Export "with memory" (FR-006, opt-in)
  must include `accepted` memories only, never `proposed`, `rejected` or `deleted`.

Paths you may create or change:

- Tests: `tests/unit/persona-import.test.ts`, `tests/unit/version-summary.test.ts`,
  `tests/integration/retrieval-isolation.test.ts`, `tests/integration/persona-delete.test.ts`,
  and a new e2e spec for V2/V13 if needed
- Server: `lib/server/actions/personas.ts`, `lib/server/repos/personas.ts`, a pure
  import/export mapping module beside them if it keeps the action thin (same split as
  `memory-service.ts`), `lib/server/blob.ts` (delete by prefix only)
- Docs: `docs/persona-format.md`
- UI: `components/library/quick-create-dialog.tsx` (new folder), `components/persona-studio.tsx`,
  `components/studio-sidebar.tsx` (the Quick create entry), `components/studio-editor.tsx`
  (import review, Export, danger zone, Versions tab), `lib/types.ts` (`EditorTab`)
- A new Drizzle migration under `drizzle/` only if the schema really lacks a column the
  tasks need (check `data-model.md` first)

**Handoff line:** nothing in R5 depends on Polish or rooms (`components/room-chat.tsx`
stays hidden). Export never includes credentials or tool-source secrets (FR-025). Restore
of an old version is out of scope (FR-005). If a task seems to need more, STOP.

## 5. Allowed bookkeeping

- Tick `[X]` in `tasks.md`, only after a green run of the related tests.
- Append to the Log in this file.
- Add decisions to `plan.md` under a dated "Implementation decisions" bullet.
- Ask for a status change in the roadmap (`.specify/memory/roadmap.md`) via `/speckit-roadmap-write` (Claude) or
  `/speckit.roadmap.write` (opencode). Don't hand-edit the ledger.

## 6. Frozen

`.specify/memory/constitution.md`, `spec.md`, everything under `contracts/` (unless a task
names it), `data-model.md`, existing tests (add new ones; don't weaken old ones),
`drizzle/` migrations already committed (add new migrations, never edit old ones).
A needed change to anything frozen means **STOP and report**.

## 7. STOP rules

- Don't install or upgrade dependencies without human approval.
- Don't edit outside the owned paths in section 4.
- Don't commit transcripts, logs, `.env*`, `.pglite*`, `.blob*` or agent session files.
- If a term means two things, or a test fails for a reason outside your tasks, ask.

## 8. Commands per agent

| Step                       | Claude Code                | opencode                                                             |
| -------------------------- | -------------------------- | -------------------------------------------------------------------- |
| Brief before building      | `/speckit-roadmap-brief`   | `/speckit.roadmap.brief`                                             |
| Build the next tasks       | `/speckit-implement`       | `/speckit.implement` (or `opencode run --command speckit.implement`) |
| Check after building       | `/speckit-roadmap-debrief` | `/speckit.roadmap.debrief`                                           |
| Reconcile roadmap vs specs | `/speckit-roadmap-sync`    | `/speckit.roadmap.sync`                                              |
| Find leftover work         | `/speckit-converge`        | `/speckit.converge`                                                  |

Commit after each task or logical group. No attribution trailers. Never commit
`package-lock.json`.

## 9. Delivery check (reviewer)

```bash
git diff --stat <pin>..HEAD     # only owned paths + bookkeeping files
npx -y pnpm@12.3.4 typecheck && npx -y pnpm@12.3.4 lint \
  && npx -y pnpm@12.3.4 test:unit && npx -y pnpm@12.3.4 test:integration
```

Every `[X]` in `tasks.md` must match a fresh green run. Changes to approval, memory or
tool-permission behavior need a review from a maintainer other than the author
(constitution, Development Workflow).

## Log

- 2026-10-24 · Claude Code (Opus 5.5) · Spec Kit 1.2.0 initialized (claude default, opencode),
  roadmap extension v0.1.0 installed from a local copy of the release zip
  (sha256 `ecc41c08…1061`). Its `extension.yml` script names were renamed
  `load-config.sh` → `load-config-sh` and `load-config.ps1` → `load-config-ps`, because
  specify 1.2.0 rejects dots in names; no other change. Roadmap path is `ROADMAP.md`
  (`.specify/extensions/roadmap/roadmap-config.yml`). ROADMAP.md 1.0.0 written. Pre-change baseline on `b71ce32`: unit 38 passed (10 files),
  integration 17 passed (5 files).
- 2026-10-24 · Claude Code (Opus 5.5) · R2 (US2) done: T062–T070 and T119 ticked. Tests:
  `citation-snapshot`, `source-snapshot` and `chat-abort` (integration) and `restore.spec.ts`
  (e2e). UI: rename and confirmed delete in the conversation list, citation status refreshed
  from `getCitation`, transcript position anchored when the source panel closes.
  `playwright.config.ts` now uses `workers: 1`. Baseline after R2: unit 38, integration 27,
  e2e 3 passed (3 mobile skipped). Debrief:
  `roadmap-reviews/debrief-2026-10-24T1215.md`; ROADMAP.md 1.0.1. Open item: T070 not
  reproduced at desktop size (see debrief F2). Next: R3.
- 2026-11-02 · Claude Code (Opus 5.5) · Fix outside R3 (owner request after the B1 live
  test): token usage was empty for Ollama Cloud. Its OpenAI-compatible endpoint streams
  usage only when `stream_options.include_usage` is set (checked live on `gpt-oss:120b`;
  field names are the standard `prompt_tokens` / `completion_tokens`). `createOllamaChatModel`
  now sets `includeUsage: true`; `handle-chat` saves usage through `toUsageMetadata`, which
  leaves `usage` out when the provider reports none (previously an empty `{}` was saved).
  The message footer shows "N in · M out tokens". Tests: `tests/unit/usage.test.ts`,
  `tests/integration/chat-usage.test.ts`, one assertion in `grounded-chat.spec.ts`. Live
  check through `getChatModel`: 73 in, 93 out. Also reformatted three files from `41e210b`
  that failed `format:check` (CI on `main` was red). Baseline: unit 57 (12 files),
  integration 29 (9 files), e2e 3 passed (3 mobile skipped). If port 3100 is busy, run
  e2e with `E2E_PORT=3200`, or Playwright reuses that server and its database. Pins in
  section 1 still name the deleted `speckit-roadmap-us2` branch; refresh them before R3.
- 2026-11-03 · Claude Code (Opus 5.5) · Pins refreshed for R3: base is `main` at `4559162`
  (PR #6), R3 starts on a new branch from `main`. The `speckit-roadmap-us2` branch is
  merged and deleted. CI on `main` is green at `4559162`; baseline unchanged (unit 57,
  integration 29, e2e 3 passed / 3 skipped).
- 2026-11-03 · Claude Code (Opus 5.5) · R3 started on `r3-live-tools` under C-11 (every tool
  call approved; write/unknown tools locked off; spec clarification 2026-11-03). PR 1 of 3:
  T071, T075, T077–T080 done (policy, fake MCP server + `mcp:fake`, repos, client, fingerprints).
  T072's claim tests are in `tool-call-claim.test.ts`; its 409 stale-hash case lands with
  the chat route (T083), so T072 stays open. Tests were written with the code, then each
  safety rule was broken on purpose to confirm a test fails (approval policy, permissions,
  claim, decide, redirect refusal, drift). Baseline: unit 72 (13 files), integration 47
  (12 files). Next: PR 2 (T081–T082, tool actions and Tools tab).
- 2026-11-03 · Claude Code (Opus 5.5) · R3 PR 2 of 3 on `r3-tool-sources` (stacked on
  `r3-live-tools`): T081 (`lib/server/tool-service.ts` + thin `lib/server/actions/tools.ts`,
  same split as knowledge) and T082 (`components/tools-panel.tsx`, shown for live personas).
  The Tools tab's form is a `role="group"`, not a `<form>`, because the editor already wraps
  every tab in one. New env `ALLOW_LOOPBACK_TOOL_SOURCES=1` lets `next start` accept
  `http://127.0.0.1` sources (e2e only; never on Vercel production). Playwright now also
  starts `pnpm mcp:fake` on `E2E_FAKE_MCP_PORT` (default 4110). Baseline: unit 72 (13 files),
  integration 57 (13 files), e2e 4 passed / 4 skipped.
- 2026-11-03 · Claude Code (Opus 5.5) · R3 PR 3 of 3 on `r3-chat-approvals` (stacked on
  `r3-tool-sources`): T072–T074, T076, T083–T086. Chat loads tools in
  `lib/server/chat/tools.ts` (route logic lives in `handle-chat.ts`, which `app/api/chat/route.ts`
  calls). Every call stops at an approval; `approvalDescriptor` carries the persona, tool and
  source; the server adds `decidedAt` when it records the decision. Pending rows are written
  before the approval chunk is sent; `execute` claims the row and checks the args hash.
  Tool errors are `ToolCallError` and don't fail the reply. The mock model calls
  `…__lookup_note` when asked about a note; the fake server fails the title "Broken note".
  Found in the browser, not by integration tests: tool errors were masked and failed the
  whole reply (fixed, test strengthened); the instruction fence didn't strip `<tools>`
  (fixed, tested). Known limit: in the live session the card shows "Approved by you"
  without the time until a reload (the time is recorded server-side). e2e helper retries
  sign-in after Better Auth's rate-limit window. T087 stays open for R6 (demo personas
  still use mock approvals). Baseline: unit 80 (15 files), integration 65 (14 files),
  e2e 5 passed / 5 skipped. Next: owner review of PRs 1–3, then `/speckit-roadmap-debrief`.
- 2026-11-03 · Claude Code (Opus 5.5) · R3 debrief (`roadmap-reviews/debrief-2026-11-03T1905.md`,
  PROCEED WITH UPDATES) and live check with `gpt-oss:120b` (`checklists/r3-live-check.md`).
  The live run found that after a decline the model asked for permission in prose and
  stopped calling the tool. The tool instructions now say the card is the permission step
  and a decline covers only that call; the rerun passed approve, decline, tool error and
  reload. ROADMAP.md 1.3.1: R3 done; T087 and tool-card polish carried to R6. Note:
  `next dev` appends a "nextjs-agent-rules" block to AGENTS.md; don't commit it by accident.
  Next stage: R4 (US4, T088–T097).
- 2026-11-05 · Claude Code (Opus 5.5) · Pins refreshed for R4. Not logged before: `1960b58`
  (2026-11-04) guards tool-source URLs against private addresses (`lib/server/ssrf.ts`,
  `lib/server/mcp/client.ts`, `tests/unit/tool-source-ssrf.test.ts`). GitHub-hosted Actions
  minutes ran out; PR #12 moves CI to a self-hosted runner on the dev host
  (`persona-studio-host`, label `persona-studio`, OS user `ps-runner`), e2e on ports
  3300/4310. Its run passed. Baseline at `1960b58`: unit 98 (16 files), integration 65
  (14 files), lint 0 errors / 2 warnings, e2e 5 passed / 5 skipped (CI run 42093096177).
- 2026-11-05 · Claude Code (Opus 5.5) · R4 (US4) built on `r4-private-memory` under C-12:
  T088–T097 ticked. Tests were written first and failed on missing modules; each safety
  rule was then broken on purpose to confirm a test fails (tool exemption by exact name,
  proposed text in the prompt, cross-persona read, owner scope, re-decide, concurrent
  decide — the last needed a new test). Files outside the §4 list: `lib/memory-states.ts`
  (pure state machine), `components/memory-panel.tsx`, the conversation page
  `app/(studio)/personas/[personaId]/chat/[conversationId]/page.tsx` (card status on reload,
  same as citations), `app/globals.css`, and the mock model in `lib/server/ai/providers.ts`
  (§4 named `test-model.ts`, which isn't the mock). One existing test changed:
  `chat-tools.test.ts` asserts the exact offered-tools list, which now includes
  `propose_memory` (still an exact match, not loosened). Baseline: unit 110 (17 files),
  integration 76 (15 files), e2e 6 passed / 6 skipped, lint 0 errors / 2 warnings. Needs
  review by a maintainer other than the author (approval and memory behavior). Next:
  `/speckit-roadmap-debrief` for R4, optionally a live check with `gpt-oss:120b`.
- 2026-11-06 · Claude Code (Opus 5.5) · PR #14 merged (`d8c4f20`). R4 debrief
  (`roadmap-reviews/debrief-2026-11-06T1255.md`, PROCEED WITH UPDATES, no must-address).
  ROADMAP.md 1.4.1: R4 done; R6 carry-over for a deleted state on chat memory cards and an
  origin excerpt on the proposal card. R4 `verified` waits on a live run of V12 with
  `gpt-oss:120b` (`checklists/r4-live-check.md`, not yet run). Vercel preview deploys
  have failed since PR #12 (not caused by R4; check before R6). Pins refreshed for R5.
  Baseline at `d8c4f20`: unit 110 (17 files), integration 76 (15 files), e2e 6 passed /
  6 skipped, lint 0 errors / 2 warnings.
- 2026-11-06 · Claude Code (Opus 5.5) · The repo moved to `decision-crafters/Persona-Studio`
  (update clones with `git remote set-url origin https://github.com/decision-crafters/Persona-Studio.git`).
  CI moves from the self-hosted runner (PR #12) to Blacksmith: `runs-on: blacksmith-4vcpu-ubuntu-2404`,
  `playwright install --with-deps` restored, e2e back on the default ports 3100/4110. The
  `persona-studio-host` runner is no longer used and can be unregistered by the owner.
- 2026-11-06 · Grok Bot (Persona Studio agent) · ROADMAP.md 1.5.0 on
  `docs/roadmap-1.5.0-release-gate`: R11 (write tools, behind the 009 review) and R12
  (release gate) placed before R7–R10; R13 private fork; spec 009 ledger entry; C-13; Q9
  and Q12 resolved by the owner; Q10, Q11, Q14 recommended, Q13 open. Pins refreshed to
  `49f2485` and §4 now lists the order of work. Docs only; no code or tests changed.
- 2026-11-06 · Grok Bot (Persona Studio agent) · R4 live check FAILED at the proposal step
  (`checklists/r4-live-check.md`): gpt-oss:120b refused "I prefer three contrasting
  options." on grounding and never called `propose_memory`. Cause: the refusal rule from
  `41e210b` ("… and stop") caught statements, not just questions; the mock model hid it.
  Fix on `fix/r4-memory-proposal-refusal` (instructions only, plus a unit test). R4 stays
  done, not verified; re-run the live check after the fix deploys.
- 2026-11-06 · Grok Bot (Persona Studio agent) · R4 live rerun PASSED after PR #18 (`fd35504`,
  production deploy from a clean tree): proposal, accept, used in a new chat, delete, not
  used after delete, and a factual question outside the sources still refused. ROADMAP.md
  1.5.1: R4 verified; R6 carry-over adds a Memory tab loading state, pending proposals in
  the Memory tab, and no "Not grounded" tag on personal/memory replies. Pins moved to
  `fd35504`. Next: preview-deploy failure, then spec 009, then R5.
- 2026-11-07 · Claude Code (Opus 5.5) · The repo moved to `decision-crafters/Persona-Studio`.
  PR #16 moved CI to Blacksmith. The preview-deploy failure was the Neon branch limit
  (outside the repo), fixed in settings. Spec 009 is written on `009-security-hardening`:
  spec (owner clarifications: the recorded PR review counts as the non-author review, key
  rotation is required, the history review covers full history plus the published tree),
  plan, research (code map at `ab6127c`), threat model (44 rows at first, 50 after the owner's review: 13
  close with removal checks only, P7 is deferred to R11), data model, contracts, quickstart and
  81 tasks (88 after the review). The analyze
  pass found 0 critical issues, and F1–F5 are fixed. Preflight at `ab6127c` matched (unit 114,
  integration 76). ROADMAP.md 1.5.2. No code changed.
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 1 on `009-part1-foundation` (base `2ceac55`).
  Done: T002, T003, T006–T011, T012–T024 and T082 (T001 was already approved).
  - The mock model moved to `lib/server/ai/mock-model.ts`, loaded by a dynamic import, and
    `getChatModel` is now async.
  - New `lib/server/log.ts` (`logError`/`logWarn`, redacting) replaces every `console` call
    in lib/ and app/. A `no-console` lint rule enforces it.
  - New `pnpm threat-model:status`.
  - The 13 removal checks are logged in `specs/009-security-hardening/reviews/removal-checks.md`.
    S2, P6 and D2 have two layers, so their checks disable both.
  - D2 had no real test; added `removed-source-retrieval.test.ts`.
  - Threat model: 13 closed, 34 open, D4 accepted, I4 waiting on its conditions, P7 deferred.
  - Existing tests changed mechanically only: the import path for `createMockChatModel`, and
    `providers.test.ts` now awaits `getChatModel`, with the same expectations.
  - New baseline: unit 126 (21 files), integration 77 (16 files), e2e 6 passed / 6 skipped,
    lint 0 errors / 2 warnings.
  - Next: US2 outbound (T033–T042) or US1 uploads and limits (T025–T032).
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 2 (US2, outbound) on `009-part2-outbound`
  (base `6345192`). T033–T042 are done.
  - `undici` 7.30.1 added at an exact version (owner-approved). Node 24 bundles undici 7
    and Node 22 bundles 6.21, so `pinnedFetch` uses the package's own fetch and Agent.
  - New `lib/server/net/pinned-fetch.ts`: every outbound connection goes only to the
    addresses that passed the check. Both guards resolve once per hop or request.
  - `isPrivateAddress` now normalizes IPv6 and refuses 6to4 wrapping a non-public address,
    Teredo, IPv4-compatible forms, site-local and expanded spellings.
  - URL bodies are capped at 5 MB while streaming.
  - MCP tool calls have a 30 s limit and `maxRetries: 0`.
  - The loopback opt-in warns once at startup, and the Tools tab shows a notice
    (`toolSourceNotices` action).
  - Fake MCP gained `sseEndpoint`, `callHttpStatus`, `callDelayMs` and a `requests` log.
  - Removal checks are logged. O5 has two layers: our guard and the SDK's same-origin
    check, each proven by its own test.
  - Threat model: 18 closed (all of O1–O7), 29 open.
  - New baseline: unit 154 (22 files), integration 89 (19 files), e2e 6 passed /
    6 skipped, lint 0 errors / 2 warnings.
  - Next: US1 uploads and limits (T025–T032) or US6 access (T043–T052, T083).
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 3 (US1 uploads and limits) on
  `009-part3-uploads-limits` (base `f2b4945`). T025–T032 are done.
  - **Upload type rule:** the extension must be allowed, and the declared type must be
    allowed or unknown. This deviates from T026's "both", because browsers often send no
    type for Markdown.
  - **Content check:** new `lib/server/ingestion/content-check.ts` checks the bytes before
    indexing: `%PDF-`, UTF-8 with no NUL, and the stored size.
  - **Per-persona source limit:** `KNOWLEDGE_MAX_SOURCES_PER_PERSONA`, default 200,
    checked before storing.
  - **Rate limits:** new `lib/server/rate-limit.ts` with Postgres counters (table
    `rate_limit_counters`, migration `drizzle/0002_rate_limits.sql`) on chat replies,
    tool executions and ingestion. A tool call past the limit is claimed and then
    recorded as failed, so it never runs.
  - **Error code:** new `rate_limited` (429).
  - **Upload errors:** fixed messages in place of raw ones.
  - **Docs:** `.env.example` documents the new limits.
  - Removal checks are logged (10, every file verified byte for byte).
  - Threat model: 22 closed (O1–O7, U1–U4 and the part 1 rows), 25 open.
  - New baseline: unit 154 (22 files), integration 103 (21 files), e2e 6 passed /
    6 skipped.
  - Next: US6 access and deletion (T043–T052, T083), or US5 secrets.
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 4 (US6 access and deletion) on
  `009-part4-access-deletion` (base `be9d2c3`). T004, T043–T052 and T083 are done.
  - **Sweep:** `route-sweep.test.ts` discovers every action and route from the file system
    and refuses each with no session, a forged cookie, and a valid non-owner session. It
    found no gaps.
  - **Sign-in limits:** Better Auth limits are on in every environment, stored in the
    database (new `rate_limit` table), with sign-in at 10 per 5 min per address. The e2e
    helper still fits.
  - **Cross-site:** `lib/server/request-origin.ts` refuses cross-site POSTs to chat and
    upload. `next.config.mjs` adds security headers. The new e2e
    `tests/e2e/security.spec.ts` proves the server-action origin check.
  - **Deletion:** `deletePersonaRow` queues every stored file in `pending_file_deletions`
    within the same transaction. The new `lib/server/persona-delete.ts` (`deletePersona`,
    `drainPendingFileDeletions`) deletes them after commit and retries failures. R5's
    delete action must call `deletePersona`.
  - Migration `drizzle/0003_auth_limits_file_deletions.sql`.
  - Removal checks are logged. S2, P6 and D2 were done earlier; S5's first attempt crashed
    the worker and was redone.
  - Threat model: 29 closed (all O, U, S and D rows except D4, which is accepted),
    18 open.
  - New baseline: unit 154 (22 files), integration 128 (27 files), e2e 10 passed /
    6 skipped, lint 0 errors / 2 warnings.
  - Next: US5 secrets (T053–T059, T084), then US4 injection (T005, T060–T064, T085–T087).
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 5 (US5 secrets) on `009-part5-secrets`
  (base `1109e55`). T053–T059 and T084 are done.
  - **Encryption:** stored secrets now use envelope v2 with a key id, and
    `APP_ENCRYPTION_KEY_PREVIOUS` is read during rotation.
  - **Rotation:** new `pnpm secrets:rotate` (`lib/server/secrets-rotate.ts`, per row,
    compare-and-set, resumable). It runs with `--conditions=react-server`, checks the keys
    before opening the database, and calls the new `closeDb()`. The owner procedure is in
    `docs/deploy.md`.
  - **Two leaks fixed:** failed ingestions stored and logged the storage path (owner id
    and original file name); URL fetch errors stored raw network text.
  - **Logging:** `logError` now also redacts storage paths.
  - **Fake MCP:** new `echoHeadersOn401` option, which proves credentials echoed by a
    server never reach logs or stored errors.
  - Threat model: 33 closed (all K rows), 14 open.
  - New baseline: unit 160 (23 files), integration 134 (29 files), e2e 10 passed /
    6 skipped.
  - Next: US4 planted instructions (T005, T060–T064, T085–T087). It touches approval and
    memory behavior, so it needs the owner's recorded PR review.
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 6 (US4 planted instructions) on
  `009-part6-planted-instructions` (base `2d787fe`). T005, T060–T064 and T085–T087 are
  done, and P8's removal check (missed in part 1) has been run.
  - **Escaping:** untrusted text in the instructions is escaped, not stripped. The persona
    name is now escaped too; it was unescaped in the rules section. The prompt wording is
    unchanged.
  - **Obedient mock model:** `createObedientMockModel` in `mock-model.ts`, plus planted
    fixtures in `tests/fixtures/injection/`.
  - **Memory origin:** proposals record `originKind`, `originLabel` and `originExcerpt`
    (`lib/memory-origin.ts`), and the card flags "Not from you" for a passage or tool
    result.
  - **Render safety:** `render-safety.test.ts` parses rendered HTML. No new dependencies.
  - Threat model: 39 closed, 2 accepted (I4 now in effect), 8 open (P4, P5, L1–L6),
    P7 deferred.
  - New baseline: unit 176 (25 files), integration 142 (31 files), e2e 10 passed /
    6 skipped.
  - **Needs the owner's recorded GitHub review** (approval and memory behavior; Q14).
  - Next: US7 and US8 release work (T065–T073, T088), then US3 (T074–T078).
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 7 (US7 and US8 release) on
  `009-part7-release` (base `5f5f2ad`). T065–T073 and T088 are done.
  - **New workflow:** `.github/workflows/security.yml`.
    - TruffleHog image pinned by digest; PR diffs and full history on `main`.
    - Licence check: `pnpm licence:check --check`, which generates
      `THIRD_PARTY_NOTICES.md` (listed in `.prettierignore`).
    - Dependency audit: `pnpm audit --prod --audit-level=high`.
  - **Dependencies:** shadcn moved to devDependencies; six exact overrides in
    `pnpm-workspace.yaml`. The audit went from 1 critical and 32 high to 0.
  - **Inventory:** `pnpm release:inventory` generates `release/inventory.md`.
  - **Tree cleanup:** deploy URL and real ids rewritten, v0 generator tag removed, demo
    personas labelled "Sample".
  - **SECURITY.md** added.
  - Threat model: 44 closed, 2 accepted. Open: P4 and P5 (US3), and L2, which stays open
    for history until Q10 (author emails and a deploy URL in 2 commits).
  - New baseline: unit 180 (26 files), integration 142 (31 files), e2e 10 passed /
    6 skipped.
  - **PR #27 (US4) still has no recorded owner review (Q14).**
  - Next: US3 (T074–T078), then the review record.
- 2026-11-07 · Claude Code (Opus 5.5) · 009 part 8 (US3 write-tool gate) on
  `009-part8-write-tool-gate` (base `f01d097`). T074–T077 are done; T078's record is
  prepared, but its outcome is pending.
  - **Gate:** `WRITE_TOOLS_REVIEWED = false` is a literal in `lib/server/mcp/policy.ts`.
    The refusal message names `reviews/write-tools.md`.
  - **Binding test:** `approval-binding.test.ts` proves that an approval works only in its
    own conversation. The first version was refused by the wrong rule; it was fixed.
  - **Review record:** `specs/009-security-hardening/reviews/write-tools.md` lists the
    PRs and rows in scope and what to confirm.
  - **Roadmap:** ROADMAP.md 1.5.3, with 009 in progress.
  - Threat model: 46 closed, 2 accepted, L2 open (Q10), P7 deferred to R11.
  - New baseline: unit 180 (26 files), integration 147 (33 files), e2e 10 passed /
    6 skipped.
  - **To finish 009:**
    1. The owner records GitHub reviews on #27 and this PR.
    2. Fill in `reviews/write-tools.md` and set it to `passed`.
    3. Q10 decides L2.
  - **After that:** R11 (a separate PR flips the constant and adds the P7 tests), then R5
    and R6.
- 2026-11-07 · Claude Code (Opus 5.5) · 009 write-tool review **passed**. The owner's
  comment reviews of #27 and #29 are recorded in
  `specs/009-security-hardening/reviews/write-tools.md`, with 4 findings: 2 fixed in #29,
  2 accepted to watch. T078 is done. **R11 is unlocked.**
  - **ROADMAP.md 1.6.0:** R12 gains a public README with screenshots, a "Deploy with
    Vercel" button and an end-to-end release check before Q10. Submitting to the Vercel
    templates gallery is listed as an owner step after release.
  - **Order of work:** R11, R5, R6, then R12 (README, deploy button, end-to-end check,
    clean-clone install), then Q10.
- 2026-11-07 · Claude Code (Opus 5.5) · R11 (write tools) on `r11-write-tools` (base
  `2ccf95d`). T122–T126 are done.
  - **Gate on:** `WRITE_TOOLS_REVIEWED = true`, tied by test to the passed review record.
  - **Tools tab:** write and unknown tools can be set to needs-approval (never automatic),
    driven by `allowedPermissions` in the tool DTO. The card warns for write calls.
  - **Tests:** P7 tests in `write-tools.test.ts`; the R3-era tests were updated to the R11
    rule. The obedient model now passes a `body` for `create_note`.
  - Threat model: 47 closed, 2 accepted. Only L2 is open (Q10).
  - ROADMAP.md 1.6.1: R11 done.
  - New baseline: unit 187, integration 152, e2e 10 passed / 6 skipped.
  - **Needs the owner's recorded review** (tool permissions).
  - Next: R5 (US5), then R6, then R12.
- 2026-11-07 · Claude Code (Opus 5.5) · ROADMAP.md 1.7.0 (owner agreed): Q12 revised. The
  public example guides for GitHub, Notion, Google Drive and Tavily go into R12's
  "Connecting MCP servers" guide, which must state honestly that header-token HTTP/SSE
  servers work, stdio servers need a bridge, and OAuth-only servers aren't supported yet. New
  backlog entry 010 (OAuth sign-in for tool sources, undecided). §4 is updated to match.
- 2026-11-07 · Claude Code (Opus 5.5) · Spec 010 (OAuth sign-in for tool sources) specced,
  docs only, on branch `010-oauth-tool-sources`. Spec, plan, research (R1–R14), data model,
  threat-model rows T1–T11, contract, quickstart, and 50 tasks in 6 PRs. The owner answered
  three clarifications: one shared sign-in per MCP server across personas (permissions stay
  per persona), one auth method per source, and owner-entered clients in scope. Analyze found
  no critical issues; the 6 top findings were fixed. No new dependency: `@ai-sdk/mcp` already
  implements the flow, and its `fetchFn` lets every request use `guardedToolFetch`.
  ROADMAP.md 1.8.1: 010 specced, stage placement left to the owner. **No implementation until
  the owner reviews the spec and plan.**
- 2026-11-07 · Claude Code (Opus 5.5) · Owner placed 010 next (before R5, R6, R12). 010
  PR 1 (foundation, T001–T013) on branch `010-part1-foundation`: migration 0004 (three OAuth
  tables, `tool_sources.auth_method` with a one-method check and a header backfill,
  `needs_sign_in`, `oauth_sign_in` rate-limit action), `setToolSourceAuthMethod`,
  connection release on switch and removal, origin and resource checks, the guarded OAuth
  fetch, and a fake OAuth authorization server in `tests/fake-mcp/server.ts`. Removal checks
  for T3, T4, T9 and T10 logged. The 009 rotation fixture now sets `auth_method`.
  - New baseline: unit 204, integration 176.
  - **Needs the owner's recorded review** (tool behaviour).
- 2026-11-07 · Claude Code (Opus 5.5) · 010 PR 2 (US1 sign-in, with revocation) on branch
  `010-part2-sign-in`: T014–T028 and T036, plus the release-with-revocation parts of
  T035/T037 and the OAuth log redaction (T044 patterns). Migration 0005 (`oauth_clients.server_info`).
  Discovery, the database-backed provider, start and callback (`/api/tools/oauth/callback`,
  added to the route sweep as a sign-in-redirect route), the shared sign-in, the
  `oauth_sign_in` rate limit, RFC 7009 revocation on removal, switch-away and persona
  delete, and the Tools tab sign-in UI. e2e `tools-oauth.spec.ts` runs the real browser
  flow against a second fake server. Removal checks for T1, T2, T7, T8 and T11 logged.
  - Note: locally, port 3100 is taken by another app; run e2e with `E2E_PORT=3197`.
  - **Needs the owner's recorded review** (tool behaviour).
- 2026-11-07 · Claude Code (Opus 5.5) · 010 PR 3 (US2, staying connected) on branch
  `010-part3-stay-connected`: T029–T034. Renewal on use under a lease (one refresh at a
  time; waiters poll for the new version), compare-and-set on the library's 401 refresh,
  "reconnect needed" with tokens deleted when renewal fails or access is revoked, the chat
  banner "{source} needs you to sign in again", and approved calls on a source that can't
  open are now recorded as failed (never left "approved"). Removal checks for T6 and the
  lapsed-card rule logged.
  - **Needs the owner's recorded review** (tool behaviour).
- 2026-11-07 · Claude Code (Opus 5.5) · 010 PR 4 (US3, sign out) on branch
  `010-part4-sign-out`: T035–T039. `signOutConnection` deletes the tokens first, then asks
  the provider to revoke; the `oauthSignOutImpact` and `signOutOAuth` actions; the Sign out
  button and a confirm dialog listing the personas it disconnects; e2e extended. Removal
  check for T7 (sign-out) logged.
  - **Needs the owner's recorded review** (tool behaviour).
- 2026-11-07 · Claude Code (Opus 5.5) · 010 PR 5 (US4, owner-entered client) on branch
  `010-part5-manual-client`: T040–T042. `saveOAuthClient` (client ID 1–255 characters,
  optional secret up to 1024, encrypted, never returned) re-discovers the listed sign-in
  server, stores a `manual` client for this deployment's callback address, and starts the
  sign-in. The Tools tab shows the client form with the exact callback address and a Copy
  button. A third e2e fake server (registration off, client registered by hand) covers it
  in the browser.
  - **Needs the owner's recorded review** (tool behaviour).
- 2026-11-07 · Claude Code (Opus 5.5) · 010 PR 6 (polish) on branch `010-part6-polish`:
  T043–T050. Key rotation now walks every encrypted column (`SECRET_COLUMNS`: header token,
  OAuth access and refresh tokens, client secret; pending sign-ins deleted), with a guard
  test that every `*_ciphertext` column is listed. Secrets sweep (`oauth-secrets.test.ts`)
  and an OAuth redaction unit test with a removal check (T5). Rows T1–T11 moved into 009's
  threat model, all closed (61 rows: 58 closed, 2 accepted, only L2 open, Q10). Guide
  section `docs/connecting-mcp-servers.md` (OAuth). ROADMAP.md 1.8.3: 010 implemented.
  - Quickstart run (T049): typecheck, lint, format clean; unit 205, integration 229; full
    e2e 12 passed / 8 skipped (mobile duplicates), with `E2E_PORT=3197` locally.
  - New baseline: unit 205, integration 229, e2e 12 passed / 8 skipped.
  - Open for later: R5's persona export must leave out every `*_ciphertext` column; a
    manual check against one real OAuth provider before 010 becomes `verified`.
  - **Needs the owner's recorded review** (tool behaviour).
- 2026-11-08 · Claude Code (Opus 5.5) · 010 debrief (PROCEED WITH UPDATES; F1 no recorded
  review on #35–#40). The owner reviewed #35–#40 on #41 (comment review 01:03 UTC) and
  asked for four fixes, made in #41 with tests (`oauth-review-fixes.test.ts`) and removal
  checks: Medium T7 (a sign-out during a refresh brought tokens back), Low T3 (`iss`
  required when advertised), Low T6 (refresh time limit below the lease), Low (metadata
  read capped while streaming). Review record `specs/010-oauth-tool-sources/reviews/implementation.md`:
  Outcome passed. ROADMAP.md 1.8.4. 010 stays `implemented` until the real-provider check.
- 2026-11-08 · Claude Code (Opus 5.5) · R5 brief (`roadmap-reviews/brief-2026-11-08T0140.md`,
  PROCEED WITH UPDATES); the owner answered its two questions: memories in an imported file
  are listed as not imported, and tool sources are left out of the export format.
  ROADMAP.md 1.9.0 records R5's outcome, scope and decisions (R5 in-progress). R5 built on
  branch `r5-setup-portability`: T098–T104, T118, T120, T121.
  - `lib/persona-format.ts` (pure): the versioned persona file, export from an allow-list,
    import parse-then-review, version change summaries. `lib/server/persona-service.ts`
    and actions: export (accepted memories only when opted in), import preview and import
    (version 1 origin `import`), typed-name hard delete on 009's `deletePersona`, versions.
  - UI: Quick create dialog (library and sidebar), import review in New persona, Export
    and a danger zone in the editor, read-only Versions tab. `docs/persona-format.md`.
  - Tests: unit 205 → 220 (persona-import, version-summary); integration adds
    persona-portability (10, incl. a credential check against real stored secrets) and
    retrieval-isolation (V8); e2e `persona-portability.spec.ts` (V2, V13).
  - **Needs the owner's review** (persona delete and export touch FR-002 and C-12).
- 2026-11-08 · Claude Code (Opus 5.5) · R6 brief (`roadmap-reviews/brief-2026-11-08T0200.md`,
  PROCEED WITH UPDATES); the owner chose: trim the mock layer but keep the mock model, keep
  the Sample personas behind the dev flag, move T115 (Deploy button) to R12. ROADMAP.md
  1.10.0: R5 done, R6 scope and decisions, R6 in progress. R6 PR 1 on branch
  `r6-part1-settings`: T105–T108.
  - Settings service and actions; a reply uses persona → workspace → deployment model;
    migration 0006 makes the workspace default optional; the model list includes Ollama
    Cloud and, when configured, Vercel AI Gateway models (owner request); `testChatModel`
    counts against the reply limit. Settings page, Soul-tab model picker, later-phase
    links hidden, mock footer removed.
  - Found for PR 2: the sidebar's section labels fail colour contrast (axe "serious") on
    every page; T110/T111 fix it and raise all specs to serious + critical.
- 2026-11-08 · Claude Code (Opus 5.5) · R6 PR 2 (accessibility and local times) on branch
  `r6-part2-accessibility`: T109–T111, T113 and the R2 carry-over. New `a11y.spec.ts`
  (axe serious + critical on all primary screens at desktop and 360 px, no sideways
  scroll, keyboard-only run, local times in Asia/Tokyo); every spec raised to serious.
  Contrast fixes, portrait initials via CSS, decorative portraits in labelled controls,
  `aria-valuetext` on tone sliders, `LocalTime`. e2e infrastructure: specs reuse the
  owner session (009's 10-per-5-minutes sign-in limit), 60 s test timeout, grounded-chat
  no longer assumes it runs first.
- 2026-11-08 · Claude Code (Opus 5.5) · R6 PR 3 (card carry-overs) on branch `r6-part3-cards`.
  R3: message parts render in order (text before a tool call above its card, the answer
  below), no empty bubble while a card waits, and the decision time shows right away
  (client-side until a reload brings the server's). R4: memory cards show a deleted state
  (`deleted` added to the card status, C-12(b) additive); the origin excerpt was already
  quoted since 009 (F5 closed); a loading state in the Memory tab; pending proposals in the
  context panel; a reply that proposed a memory is labelled "From your conversation, not
  from this persona's knowledge" instead of "Not grounded" (still marked, constitution
  III). T087 (mock tool timers) moves to PR 4 with the mock trim.
- 2026-11-08 · Claude Code (Opus 5.5) · R6 PR 4 (mock trim and credentials) on branch
  `r6-part4-mock-trim`: T114 (trimmed per the owner: `lib/mock-chat.ts` removed, the mock
  model and the Sample personas kept; Sample chats are read-only), T087 (mock tool timers
  and helpers removed), T112 (deployment-key sweep; fixed a real leak where "Test this
  model" returned raw provider error text, now redacted, removal check logged).
- 2026-11-08 · Claude Code (Opus 5.5) · R6 PR 5 (release check, part 1) on branch
  `r6-part5-release`: AGENTS.md rewritten (T116); `checklists/r6-release-check.md` maps
  V1–V16 to CI tests and holds the live-session tables (deploy timing, 010 real-provider
  check). T117's live session is pending with the owner.
- 2026-11-08 · Claude Code (Opus 5.5) · R6 closed (branch `r6-close-out`). Live release
  check on a throwaway Vercel project (deleted afterwards), recorded in #49: V2–V6 and V16
  live with the real model, V1 partial, owner accepted CI evidence for V7–V15. Setup
  findings fixed in #50 (`vercel.json` framework preset; clear message when
  `BLOB_WEBHOOK_PUBLIC_KEY` is missing; create the Blob store from the Storage tab). 010
  verified against Notion's MCP server on the owner's deployment (ROADMAP 1.11.1); #51 fixed a sent
  message's time moving on approval. Debrief `roadmap-reviews/debrief-2026-11-08T1756.md`;
  owner moved SC-011 (timed deploy) to R12 (ROADMAP 1.12.0). Baselines on main: unit 221,
  integration 264, desktop e2e 15 passed. Next: R12 (needs Q10, repo visibility).
- 2026-11-12 · Claude Code (Opus 5.5) · Roadmap moved to `.specify/memory/roadmap.md` and
  synced to 1.15.1 (#69): Q10 revised (repo stays private; R13 no longer waits for R12),
  012 and R14 in progress, R12 in progress. 012 PR10 in two parts: PR10a (#70, branch
  `012-part10a-threat-model`) moves SR1–SR14 into 009's threat model and fixes
  `threat-model-status` for two-letter IDs; PR10b (branch `012-part10b-docs`) adds
  scheduling docs (`docs/deploy.md`, README) and a schedules screenshot. Baselines on
  PR10a: unit 274, integration 389. `pnpm threat-model:status` (after #70): 77 rows,
  blocking L2, SR5, SR6. Next: owner's Q14 review (T048) and SR-A1 signature; then 012
  T063/T064 and 009 T079 (live checks).
- 2026-11-14 · Claude Code (Opus 5.5) · 012: #73 merged (T038 reason-sentence test, T080
  goal met then re-enabled, "Goal met on run N"; debrief 2026-11-14, proceed with updates),
  #74 merged (CI keeps Playwright results on failure; axe waits for the page title in the
  schedules spec), #75 merged (spec-status 0.2.0 extension; roadmap 1.15.6, 001 verified
  after the measured pass on a branch preview). Roadmap 1.15.7 records the C-11 amendment
  in force since #72. Baselines on main: unit 286, integration 392.
  `pnpm threat-model:status`: 77 rows, blocking L2 only. Next: scrub the private
  deployment name from three 012 and three 001 files (C-13, helps L2); then 012 T063/T064
  (needs `CRON_SECRET`) and 009 T079–T081.
- 2026-11-14 · Claude Code (Opus 5.5) · 001 follow-up (FR-029): the owner can sign out, from
  the sidebar's Account details dialog and a new Account section in Settings
  (`components/auth/sign-out-button.tsx`, Better Auth `authClient.signOut()`). The session
  ends on the server: an old session cookie no longer opens the studio
  (`tests/e2e/sign-out.spec.ts`). No sign-up by design: one owner per deployment (FR-029);
  accounts for other people are roadmap 005. Baselines: unit 295, integration 392, e2e 27
  passed (21 mobile skips).
- 2026-11-15 · Claude Code (Opus 5.5) · 012 live check (T064) passed on production, both
  parts (#84, #86; Relay [internal ref], clicks by OpenAI under the owner's grant): a
  Vercel-scheduled run with a citation, and an approval-needed run approved from the Runs
  inbox. Fixes from it: sign-out (#82), empty one-time date (#83), one citation chip per
  source (#87). Roadmap 1.16.0: L2 deferred to R12 (owner, after the revised Q10), so
  `pnpm threat-model:status` exits 0 for the private phase and `--release` still blocks on
  L2; 012 T020 struck (not needed), T058 moved to rooms, T065 done (84/84). Next: 009 T081
  (status exits 0, debrief), then T080 (009 → implemented); then 012's debrief.
- 2026-11-15 · Claude Code (Opus 5.5) · 009 done: T081 (`pnpm threat-model:status` exits 0;
  `--release` blocks on L2), debrief `specs/009-security-hardening/roadmap-reviews/debrief-2026-11-15T0220.md`
  (proceed with updates, no must-address), T080 (roadmap 1.17.0: implemented, Q8 resolved,
  Outcome/Scope name R12's `--release` gate), then **verified** with the owner's agreement
  (1.17.1). Recorded verified: 3 of 12. 012's dependency on 009 is satisfied; 012 is 84/84 and
  `in-progress` (spec 0.3.0 reports SS_TASKS_DONE_STATUS_EARLY, info). Next: 012 debrief and
  verify-readiness, then 012 → implemented → verified.
- 2026-11-15 · Claude Code (Opus 5.5) · 012 done: second debrief
  `specs/012-scheduled-runs/roadmap-reviews/debrief-2026-11-15T0300.md` (earlier must-address
  findings resolved; none new), spec.md goal-mode wording aligned with the contract, then
  roadmap 1.17.2 (012 implemented, stage R14 done) and 1.17.3 (012 **verified**, owner
  agreement; private phase, `--release` still blocks on L2). Recorded verified: 4 of 12.
  Next new work: 007 Research runs (`/speckit-tasks`); R12 remains for any public release.

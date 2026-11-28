---
description: "Task list for 018 One-click deploy"
---

# Tasks: One-click deploy

**Input**: design documents from `specs/018-one-click-deploy/`: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/deploy-button.md](./contracts/deploy-button.md), [quickstart.md](./quickstart.md).

**Tests**: required. The constitution (IX) puts tests first, and this changes a public link that must never carry a secret (FR-007). Each test task is written to fail first.

**Organization**: by user story. **PR1** (T001–T010) lands before the repository goes public. **PR2** (T011–T015) follows the owner's gate 3, because the Deploy button can only clone a public repository (FR-008).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task).
- **[Story]**: US1 (deploy in one flow), US2 (know before you click), US3 (the promise is measured).

---

## Phase 1: Setup

- [x] T001 Confirm the guide anchor the button links to: the new heading in `docs/deploy.md` is `## Deploy with the button`, whose GitHub anchor is `#deploy-with-the-button` (contracts/deploy-button.md `envLink`). Note it at the top of the US2 phase if it changes.

---

## Phase 2: Foundational (the URL helper both buttons use)

**⚠️ US1 and US2 depend on this phase.**

- [x] T002 Update `tests/unit/repo-url.test.ts` so `deployUrl("https://github.com/example/persona-studio")` is checked against the contract (`contracts/deploy-button.md`). It should fail against the current helper. The test checks:
  - the parameters, in order: `repository-url`, `project-name=persona-studio`, `repository-name=persona-studio`, `stores`, `env`, `envDescription`, `envLink`;
  - decoded `stores` equals `[{"type":"integration","integrationSlug":"neon","productSlug":"neon","protocol":"storage"},{"type":"blob","access":"private"}]`;
  - `env` equals `OLLAMA_API_KEY,BETTER_AUTH_SECRET,APP_ENCRYPTION_KEY,OWNER_EMAIL`;
  - decoded `envDescription` equals the contract's sentence;
  - decoded `envLink` equals `https://github.com/example/persona-studio/blob/main/docs/deploy.md#deploy-with-the-button`;
  - there's no `envDefaults` and no other parameter (FR-007);
  - an invalid or empty address still gives `null` (016).
- [x] T003 Implement the full URL in `deployUrl()` in `lib/repo-url.ts`. Build `stores` with `encodeURIComponent(JSON.stringify(...))`, and keep the parameter order fixed. Update the doc comment to cite 018 FR-001–FR-003 and FR-007. T002 passes.

**Checkpoint**: the landing page's Deploy section (016 `LandingDeploy`, which calls `deployUrl()`) now gives the one-click URL whenever `NEXT_PUBLIC_REPO_URL` is set.

---

## Phase 3: User Story 1 - Deploy your own studio in one flow (Priority: P1) 🎯 MVP

**Goal**: the README's button starts Vercel's flow that creates the database and the private Blob store and asks for the four values.

**Independent Test**: T004 passes, and the README link decodes to the contract's parameters. The live flow is US3 (Q3–Q5).

- [x] T004 [US1] Write `tests/unit/readme-deploy-button.test.ts`, which should fail first. It reads `README.md`, finds the `[![Deploy with Vercel](https://vercel.com/button)](…)` link, and checks the link equals `deployUrl("https://github.com/decision-crafters/Persona-Studio")`. It also checks that the README holds no value for any of the four keys (FR-007; SC-004).
- [x] T005 [US1] Replace the button link in `README.md` (the "Deploy with Vercel" section) with the URL from `deployUrl("https://github.com/decision-crafters/Persona-Studio")`, so T004 passes. Keep the note that the button works once the repository is public (FR-008).
- [x] T006 [P] [US1] Check that `tests/e2e/landing-demo.spec.ts` still passes with no `NEXT_PUBLIC_REPO_URL` (no Deploy link, 016). Add a `tests/unit/repo-url.test.ts` case that the landing page's `deployHref` is `deployUrl(process.env.NEXT_PUBLIC_REPO_URL)`, if `components/landing-page.tsx` doesn't already build it that way.

**Checkpoint (US1)**: both buttons carry the one-click URL from one helper.

---

## Phase 4: User Story 2 - Know what you need before you click (Priority: P2)

**Goal**: a short README summary and a guide section (the button's `envLink` target) say what's created, what's asked for, and the plan required.

**Independent Test**: from those two places alone, a reader can list the database, the Blob store, the four values with the commands for the two secrets, and the Pro plan (SC-003, quickstart Q2).

- [x] T007 [P] [US2] Add `## Deploy with the button` to `docs/deploy.md`, above `## Knowledge ingestion`. It covers:
  - **What the button creates:** a Neon Postgres database through Vercel (no separate Neon account) and a private Blob store.
  - **The four values:**
    - `OLLAMA_API_KEY`, with where to create one at Ollama Cloud;
    - `BETTER_AUTH_SECRET` and `APP_ENCRYPTION_KEY`, each from `openssl rand -base64 32`, with one sentence each on what they protect;
    - `OWNER_EMAIL`, so only the deployer can complete first-run setup on a public URL.
  - **"Requires a Vercel Pro plan"**, with the reason: the knowledge-ingestion consumer runs up to 800 s (FR-010).
  - **After the deploy:** open the site, complete setup, add a persona.
  - **If uploads show the storage setup message:** reconnect the private store from the project's Storage tab (research R3, kept until the timed deploy shows it isn't needed).
  - **Importing without the button:** link to the existing steps.
- [x] T008 [P] [US2] Rewrite the README's "Deploy with Vercel" section in `README.md` as a few lines:
  - the button;
  - what it creates and the four values it asks for;
  - "Requires a Vercel Pro plan";
  - a link to `docs/deploy.md#deploy-with-the-button`.

  Mark the Storage-tab paragraph as needed only for a manual import (FR-005). Keep the button line identical, so T004 still passes.

- [x] T009 [US2] Add a check to `tests/unit/readme-deploy-button.test.ts` that `docs/deploy.md` has the heading `## Deploy with the button`, so the `envLink` anchor resolves (FR-003). It also checks that the README deploy section mentions "Pro" and links to that anchor.
- [x] T010 Run `pnpm format:check`, `pnpm typecheck`, `pnpm lint` and `pnpm test:unit`, plus `pnpm exec playwright test tests/e2e/landing-demo.spec.ts`. Open PR1 (T001–T009) in `decision-crafters/Persona-Studio`.

**Checkpoint (PR1)**: the button, its tests and the docs are ready for going public.

---

## Phase 5: User Story 3 - The promise is measured (Priority: P2), after gate 3

**Goal**: one timed deploy from the button to a first cited answer is recorded (SC-001 / R12 SC-011). It settles the Blob webhook question (R3) and gives Hobby evidence (R6).

**Independent Test**: the record in `specs/001-grounded-persona-chat/checklists/r6-release-check.md` shows the times, steps and result against 15 minutes.

- [ ] T011 [US3] After the owner makes the repository public and sets `NEXT_PUBLIC_REPO_URL`, run quickstart Q3–Q5 with the owner. The owner clicks the README button in their Vercel Pro account and enters the four values (never in chat); Claude Code keeps the times. Then delete the throwaway project, its Neon database and its Blob store (the owner confirms).
- [ ] T012 [P] [US3] Optional: quickstart Q6, the same flow on a Hobby account up to the first build. Record what happens.
- [ ] T013 [US3] Record the run under SC-011 in `specs/001-grounded-persona-chat/checklists/r6-release-check.md` (data-model.md "Deploy record"):
  - the date and plan;
  - the start and end times, and the elapsed minutes against 15;
  - the steps, and the values asked for (names only);
  - whether uploads worked first time, and any manual fix;
  - the Hobby result;
  - the result against 15 minutes.
- [ ] T014 [US3] Update `docs/deploy.md` "Deploy with the button" from the record. Remove the Storage-tab fallback if uploads worked first time, or make it the named step if not. Add anything else the run needed (SC-005).

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T015 Record the outcome via `/speckit-roadmap-write`:
  - 018 implemented;
  - R12: 001 T115 and SC-011 done, citing the record. If 15 minutes was missed, say so and why.

  Then run `/speckit-roadmap-debrief` for 018.

---

## Dependencies & Execution Order

- **Foundational (T002–T003)** blocks US1 and US2. T002 comes before T003 (test first).
- **US1 (T004–T006):** T004 before T005; T006 is independent.
- **US2 (T007–T009):** T007 and T008 together, then T009. T008 keeps T005's button line unchanged.
- **T010** closes PR1.
- **US3 (T011–T014)** waits for gate 3, a public repository. T012 is optional and parallel to T011.
- **T015** comes last.

### Parallel opportunities

- T006 alongside T004 and T005.
- T007 and T008 together (different files).
- T012 alongside T011 (another account).

## Implementation Strategy

1. **MVP (PR1):** the helper with tests, the README button, and the guide section. The repository can go public with a working one-click button.
2. **PR2:** the timed deploy and its record close SC-011 and settle the two open questions with evidence.

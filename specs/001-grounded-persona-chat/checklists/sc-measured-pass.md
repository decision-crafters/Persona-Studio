# 001 measured pass (SC-001, SC-002, SC-006, SC-007, SC-008)

> **Record only.** This checklist is kept on `main` as the evidence for 001's verification
> (roadmap 1.15.5–1.15.6). The measurement script it describes (`tests/measure/`,
> `pnpm measure`, `pnpm measure:sign-in`) was not merged: it lived on branch
> `001-measure-sc` (last commit `3d349ec`), which the owner closed on 2026-11-14. The
> setup steps below describe that run as it happened.

This checklist closes debrief 2026-11-13 F1. Those success criteria have numeric targets, and none had a recorded measurement. The owner chose to measure them (option a) on a Vercel preview with the real model.

- SC-002, SC-006, SC-007 and SC-008 are scripted: `tests/measure/sc-001.spec.ts`.
- SC-001 is about a first-time person, so the owner times it by hand.

The data is synthetic (C-13): an invented harbour handbook (`tests/measure/handbook.ts`) and personas named "Harbour clerk N (measure …)".

## Setup (owner)

1. **Preview variables.** Preview deployments don't get the app's secrets: `OLLAMA_API_KEY`, `BETTER_AUTH_SECRET` and `APP_ENCRYPTION_KEY` are set for production only. Add them for Preview, scoped to this branch.
   - Use a new `BETTER_AUTH_SECRET` and a new `APP_ENCRYPTION_KEY`, not production's. The preview database is a copy of production, so a new key keeps production's stored tool credentials unreadable there.
   - Set `BETTER_AUTH_URL` to the branch's preview URL. Without it, sign-in points at the production URL.
   - Copy `EMBEDDING_MODEL` and `INGESTION_MODE` from production, so the timings match production.
2. **Redeploy** the branch and open its preview URL.
3. **Sign in**: `MEASURE_BASE_URL=<preview URL> pnpm measure:sign-in`. A browser window opens; sign in as the owner. The session is saved in `.measure/` (git-ignored).
4. **Run the pass**: `MEASURE_BASE_URL=<preview URL> MEASURE_COMMIT=<sha> pnpm measure`.
   - It uploads the handbook 5 times (`MEASURE_INGEST_RUNS`).
   - It asks the 20 questions, each in a new conversation.
   - It opens every citation.
   - It writes `.measure/results-<time>.json`.

## Results

Fill these in from the results file. Every citation the check couldn't confirm is listed under `toReadByHand`; read each one and record the decision.

| Criterion | Target                                                            | Samples                        | Result                                                            | Met?                                    |
| --------- | ----------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------- | --------------------------------------- |
| SC-008    | 20-page document ready within 2 min, ≥ 90%                        | 5 uploads (60 KB, 41 passages) | 5/5 ready in 2.8–3.3 s                                            | yes                                     |
| SC-007    | first words within 3 s, ≥ 90%                                     | 20 replies                     | 20/20; p50 0.62 s, p90 0.78 s, max 1.14 s                         | yes                                     |
| SC-006    | highlighted passage within 1 s, ≥ 95%                             | 19 openings                    | 19/19; p50 35 ms, p95 47 ms                                       | yes                                     |
| SC-002    | ≥ 95% of replies cite                                             | 20 replies                     | 19/20 = 95% (no margin)                                           | yes                                     |
| SC-002    | ≥ 95% of citations support the statement                          | 19 citations                   | 19/19 = 100%; none left to read by hand                           | yes                                     |
| SC-001    | persona to cited answer < 5 min; three name-only personas < 2 min | 1 scripted run each            | 8.9 s to the cited answer; 2.7 s for three personas (system time) | yes, if the owner accepts scripted time |

Run on 2026-11-13 at commit `ace7209` (locators made exact afterwards; see below) on the branch preview with the real model, and preview variables scoped to the branch. `EMBEDDING_MODEL` and `INGESTION_MODE` were left at their defaults (`openai/text-embedding-3-small`, inline).

**Notes.**

- **The one uncited reply.** "How often does the fog horn on the north pier sound?" (page 6). Retrieval missed the passage, and the reply honestly said its records don't cover it. One more miss would drop SC-002's citation rate below 95%.
- **Wording.** Three replies answered correctly in other words ("Tuesdays and Fridays", "about 9 tonnes of ice per day"). The wording check is extra information and not part of SC-002.
- **Limits.** These are small samples (20 questions, 5 uploads) on one short synthetic document, at low load. They support the targets but don't stress them.
- **Script fix.** The first preview run stopped at question 2. The "New conversation" button query also matched an untitled conversation's "Rename New conversation" and "Delete New conversation" buttons. Both locators are now exact, and the results above come from the rerun.

## SC-001 by hand (owner)

**Scripted instead (2026-11-13).** No hand timing was recorded. The same two flows were driven by a script on the same preview with the real model:

- persona to cited answer took 8.9 s (the document was ready at 6.2 s; the reply was "The lamp was relit in 1923[1]");
- three name-only personas took 2.7 s.

This is system time with no reading or typing, so it is a lower bound on a first-time person's time. The margins are about 30× (5 minutes) and 40× (2 minutes). Whether scripted time counts for SC-001 is the owner's decision; it is recorded under Sign-off.

To time it by hand instead, use these steps on the same preview with a stopwatch.

1. Start in the studio. Create a persona, add `tests/fixtures/lighthouse.txt`, and ask "When was the lamp relit?". Stop when the cited answer appears. Target: under 5 minutes.
2. Create three personas by name only (Quick create). Target: under 2 minutes in total.

## Sign-off

| Field           | Value                                                                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Date and commit | 2026-11-13; app at `ace7209` (script fixes in `93932ea`)                                                                                     |
| Preview         | branch `001-measure-sc`                                                                                                                      |
| Result          | SC-002, SC-006, SC-007 and SC-008 met as measured; SC-001 met by scripted time (8.9 s; 2.7 s)                                                |
| Decision        | Owner accepted the scripted SC-001 time and closed debrief F1 (V1's partial live run folded in, F2). 001 recorded verified in roadmap 1.15.6 |

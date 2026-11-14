# 012 quickstart validation (Q1–Q21, T063)

**Date** 2026-11-14 · **Commit** `7d410c7` (main) · **By** Claude Code, for the owner

## How it was run

Each row is backed by the automated test that exercises it, run on this commit:

- unit: 286 passed;
- integration: 392 passed;
- e2e: passed in CI run 43639676372 on `7d410c7`.

Four rows (Q1, Q2, Q8 and Q13) were also run **by hand on a local production build** (`pnpm build && pnpm start`):

- the mock model and an embedded database;
- a test-only owner and `CRON_SECRET`;
- the fake MCP server.

The scheduler was called with `curl`, as a self-hosted scheduler would call it. No real deployment, key or account was used. All data is synthetic (C-13).

The live check on the owner's deployment, with the real model and Vercel's scheduler, is T064. It is recorded separately in `checklists/live-check.md`.

## Results

| Row | Scenario                                    | Evidence                                                                                                                                                                                                                                                                                                                                 | Result |
| --- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Q1  | Create and Run now                          | **By hand:** created "Morning briefing", weekdays 08:00 London, then Run now. Run 1 completed in a new conversation with "Citation 1: lighthouse.txt, ¶ 1–6". **Tests:** e2e "create a schedule, run it now, open the run, disable it"; `schedules-run` "runs the instructions in a fresh conversation and completes with a cited reply" | pass   |
| Q2  | Scheduled time                              | **By hand:** a daily schedule at 21:12 London. The scheduler claimed nothing at 21:10 and claimed 1 run at 21:12:31; the card showed "Run 1 · Completed · 09:12 PM", next run the following day at 21:12. **Tests:** `schedules-tick` "claims a due time once …"                                                                         | pass   |
| Q3  | Approval pause                              | `schedules-run` "pauses at the approval card with a deadline; nothing has run"; e2e "a run that waits for an approval shows in the sidebar and the inbox"                                                                                                                                                                                | pass   |
| Q4  | Approve later                               | `schedules-run` "approving later runs exactly that call once and completes the run"                                                                                                                                                                                                                                                      | pass   |
| Q5  | Expiry                                      | `schedules-tick` "expires an unanswered approval: nothing runs, the card says so, and approving later is refused"                                                                                                                                                                                                                        | pass   |
| Q6  | Pre-approval                                | `schedules-preapproval` "runs a pre-approved read tool once without a card, recorded and labelled" (review passed, #72)                                                                                                                                                                                                                  | pass   |
| Q7  | Pre-approval refused for writes and changes | `schedules-preapproval` "a write tool can't be pre-approved, and pauses even if one is forced in" and "a tool whose live definition changed doesn't run, and the pre-approval needs review"                                                                                                                                              | pass   |
| Q8  | Duplicate and overlap                       | **By hand:** a second and a third scheduler call after the claim returned `claimed: 0`. **Tests:** `schedules-tick` "claims a due time once across repeated and concurrent ticks" and "skips a time while the previous run is still going"                                                                                               | pass   |
| Q9  | Missed times                                | `schedules-tick` "after an outage runs only the newest time and records the older ones as missed"                                                                                                                                                                                                                                        | pass   |
| Q10 | Crashed run                                 | `schedules-tick` "fails a run whose lease ran out, and the schedule's next time still runs"; `schedules-run` "fails as 'did not finish' …"                                                                                                                                                                                               | pass   |
| Q11 | Auto-pause                                  | `schedules-tick` "pauses a schedule after 3 failures in a row, and a completed run resets the count"; `schedules-run` "fails with a clear reason when no model provider is configured"                                                                                                                                                   | pass   |
| Q12 | Sign-in needed                              | `schedules-run` "fails the run with the source's name"                                                                                                                                                                                                                                                                                   | pass   |
| Q13 | Forged tick                                 | **By hand:** no bearer gave `401`, a wrong bearer `401`, and `CRON_SECRET` unset gave `503 not_configured`. The right secret returned counts only. **Tests:** `schedules-tick` "refuses everything when no secret is configured …" and "refuses a missing or wrong secret …"                                                             | pass   |
| Q14 | DST                                         | `tests/unit/cadence.test.ts`: London spring gap (28 March 2027, runs 02:00 BST), New York spring gap (14 March 2027, runs 03:00 EDT), and the London and New York autumn overlaps (run once, at the first)                                                                                                                               | pass   |
| Q15 | Deletion                                    | `schedules-repo` "deleting a schedule cancels queued runs and keeps past runs and their conversations" and "deleting the persona removes its schedules, pre-approvals, runs and run conversations"                                                                                                                                       | pass   |
| Q16 | Accessibility                               | e2e `schedules.spec.ts` axe checks (tab, webhook dialog, proposal card, run conversation, goal met) and "keyboard only: create a schedule and reach the inbox"                                                                                                                                                                           | pass   |
| Q17 | Continuity                                  | `schedules-continuity` "tells the next run about itself and gives it the previous notes, fenced"; e2e "a run's banner shows its summary, and the next-time note can be edited"                                                                                                                                                           | pass   |
| Q18 | Webhook                                     | `schedules-delivery`: one signed message per event, no content unless summary, never follows a redirect, checks the address again at send time and refuses loopback in production                                                                                                                                                        | pass   |
| Q19 | Proposal                                    | `schedules-proposals` (proposal card, accept with edits, reject creates nothing); e2e "a proposal card: edit and accept creates the schedule; reject creates none"                                                                                                                                                                       | pass   |
| Q20 | Goal met                                    | `schedules-goal` "stops with 'met' when the persona reports the goal met"; e2e "goal met: the schedule stops, then the owner re-enables it" (#73)                                                                                                                                                                                        | pass   |
| Q21 | Goal bounded                                | `schedules-goal` "stops with 'max_runs' after the last allowed run" and "a goal that used its maximum never starts another run"                                                                                                                                                                                                          | pass   |

## Sign-off

| Field            | Value                                                                              |
| ---------------- | ---------------------------------------------------------------------------------- |
| Result           | Q1–Q21 pass: 4 rows by hand on a local production build, all 21 by automated tests |
| Not covered here | Vercel's scheduler and the real model on the owner's deployment (T064)             |
| Decision         | Owner                                                                              |

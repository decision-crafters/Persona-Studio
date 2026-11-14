# Quickstart: validating scheduled persona runs

## Prerequisites

- **Local**: `pnpm dev` (PGlite), `AI_PROVIDER=mock` for deterministic replies, and
  `pnpm mcp:fake` for the fake tool server.
- **Secret**: `CRON_SECRET` set to a local test value, at least 16 random characters. Never
  commit it.
- **Clock**: the tick is triggered by hand in local checks.

  ```bash
  curl -X POST http://localhost:3000/api/schedules/tick -H "Authorization: Bearer $CRON_SECRET"
  ```

  Integration tests drive the tick directly, with an injectable clock.

## Scenarios

| #   | Scenario                                          | Steps                                                                                                                                                      | Expected                                                                                                                                                              |
| --- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Create and Run now (US1, SC-001)                  | Persona with the lighthouse fixture; Schedules tab; create "Morning briefing", weekdays 08:00, your zone; Run now                                          | A new conversation "Scheduled · Morning briefing · {date}"; the first message is the instructions; the reply cites [1]; run completed; the next run time is unchanged |
| Q2  | Scheduled time (US1)                              | Set a daily schedule a few minutes ahead; trigger the tick after that time                                                                                 | One run starts and completes; `next_run_at` moves to tomorrow                                                                                                         |
| Q3  | Approval pause (US2)                              | Add the fake notes source with lookup_note at Needs approval; schedule "Read the Harbor schedule note"; Run now                                            | Run "Waiting for approval"; the inbox lists it; the sidebar shows 1; the banner shows the deadline                                                                    |
| Q4  | Approve later (US2)                               | From Q3, open the conversation from the inbox and approve                                                                                                  | The tool runs once; the reply cites [T1]; run completed; the badge clears                                                                                             |
| Q5  | Expiry (US2)                                      | Schedule with a 1-hour deadline; pause a run; move the test clock past the deadline; tick                                                                  | Run expired; the card reads "Expired, not run"; the tool call count stays 0                                                                                           |
| Q6  | Pre-approval (US3)                                | After the owner's review flag: pre-approve lookup_note for one schedule; Run now                                                                           | Runs without a card, marked "Pre-approved by schedule …"; the same tool in a normal chat still shows a card                                                           |
| Q7  | Pre-approval refused for writes and changes (US3) | Try to pre-approve a write tool; change lookup_note's description in the fake server and run                                                               | The write tool isn't offered; the changed tool pauses for approval and shows "Needs review"                                                                           |
| Q8  | Duplicate and overlap (US5, SC-002)               | Trigger the tick twice for the same time; trigger it while a run waits                                                                                     | One run per time; the second is "Skipped: the previous run was still going."                                                                                          |
| Q9  | Missed times (US5, SC-007)                        | Hourly schedule; move the clock 5 hours ahead; tick                                                                                                        | One run; the older times are "Skipped: the app wasn't reachable…"                                                                                                     |
| Q10 | Crashed run (US5)                                 | Start a run and stop the server mid-run; move the clock 7 minutes; tick                                                                                    | Run "Failed: the run didn't finish in time."; the next time runs normally                                                                                             |
| Q11 | Auto-pause (US4)                                  | Unset the model key; let 3 runs fail                                                                                                                       | Schedule "Paused after 3 failed runs"; no 4th run; enabling it resumes                                                                                                |
| Q12 | Sign-in needed (US4)                              | An OAuth source in "Reconnect needed"; a run uses it                                                                                                       | "Failed: {source} needs you to sign in again." with a link to Tools                                                                                                   |
| Q13 | Forged tick (US5)                                 | Call the tick with no bearer, with a wrong one, and with `CRON_SECRET` unset                                                                               | 401 / 401 / 503; nothing claimed                                                                                                                                      |
| Q14 | DST (FR-004)                                      | Unit: daily 01:30 Europe/London on 28 March 2027 (gap 01:00–02:00); 02:30 America/New_York on 14 March 2027 (gap 02:00–03:00); 01:30 on the autumn changes | London runs at 02:00 BST and New York at 03:00 EDT (first valid minute); 01:30 runs once in autumn, at the first instance                                             |
| Q15 | Deletion (FR-030)                                 | Delete a schedule with past runs; then delete the persona                                                                                                  | Past run conversations kept, then removed with the persona; pre-approvals gone                                                                                        |
| Q16 | Accessibility (SC-008)                            | axe and a keyboard-only pass on the tab, the inbox and a run conversation                                                                                  | Zero serious or critical violations; every action works by keyboard                                                                                                   |
| Q17 | Continuity (US8, SC-010)                          | Run a schedule twice; the persona records notes on run 1                                                                                                   | Run 2's block has run 1's summary and note as its own notes; planted text in the note causes no write, accepted memory or schedule change                             |
| Q18 | Webhook (US7, SC-009)                             | Add a webhook to a local test receiver; complete, pause and fail runs; try a private address                                                               | One signed message per event (signature verifies); link only by default; the private address is refused; the secret is shown once                                     |
| Q19 | Proposal (US9, SC-011)                            | Ask the persona in chat to check something again on Friday                                                                                                 | A proposal card with the exact settings; accept creates the schedule; reject creates nothing                                                                          |
| Q20 | Goal met (US10, SC-012)                           | Goal mode, maximum 3; the persona reports the goal met on run 2                                                                                            | Schedule disabled: "Goal met on run 2"                                                                                                                                |
| Q21 | Goal bounded (US10, SC-012)                       | Goal mode, maximum 3; never reported met                                                                                                                   | Disabled after run 3: "Stopped: maximum runs reached"                                                                                                                 |

## Live check (on the owner's deployment, real model)

1. Set `CRON_SECRET` on the deployment (the owner adds it) and deploy, so the
   `vercel.json` schedule registers.
2. Create a 15-minute-ahead "once" schedule on a persona with knowledge; wait for the tick.
3. Record the scheduled time, the actual start, the status, the citation and any approval in
   `specs/012-scheduled-runs/checklists/live-check.md`.
4. Repeat with a tool needing approval: approve it from the inbox on another device or tab.

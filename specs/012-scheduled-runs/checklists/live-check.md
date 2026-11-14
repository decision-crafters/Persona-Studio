# 012 live check (T064)

The owner's production deployment, with Vercel's scheduler and the real model, for quickstart "Live check".

**Status:** part 1 passed (2026-11-14); **part 2 not yet tested**, so T064 stays open.

## Setup

- `CRON_SECRET` was set for production by the owner, and production redeployed (2026-11-14, about 21:45 UTC).
- Afterwards the tick route answered the app's own `401` without the secret. Every Vercel `tick` call from 21:45 UTC succeeded; the 95 earlier calls in the previous 24 hours failed while the secret was unset (`503 not_configured`).
- Production at the time of the run: `8215123` (#83), deployed 22:35 UTC.
- Clicks were done by OpenAI ([agent]) under the owner's one-time grant (Relay [internal ref]), with the owner signing in personally. The receipts are [internal ref], [internal ref] and [internal ref]. Server-side evidence was checked separately by Claude Code.

## Part 1: a scheduled run with a citation (passed)

| Step                                       | Evidence                                                                                                                                                                                                                                                                   | Result |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Once schedule saved                        | "T064 lighthouse once final" on an existing persona with one knowledge source, Once on 2026-11-14 at 18:09 America/New_York (23:09 UTC). The date was chosen with the calendar picker. It was created about 22:48 UTC; no Run now and no manual scheduler call ([internal ref]). | pass   |
| Vercel's scheduler called the tick         | `vercel schedules executions list tick`: execution `schx_4DP631BZPXB2210ESP6HXBZZRA`, invoked by the schedule, **succeeded at 23:15:23 UTC**. The previous call (23:00:23) was before the due time.                                                                        | pass   |
| The run started and completed              | The schedule card shows "Run 1 · Completed" and "No next run". The run's conversation is labelled "Scheduled run · T064 lighthouse once final · Run 1 · Completed", with message times of 18:15 Eastern (23:15 UTC), matching the 23:15:23 call.                           | pass   |
| Grounded, cited answer from the real model | "The lamp was relit in 1923 [1]." Citation 1, "lighthouse.txt, ¶ 1–6", opens the source passage holding that sentence. "Grounded in 1 source"; model `ollama:gpt-oss:120b`.                                                                                                | pass   |

The run started about 6 minutes after its time, on the next 15-minute call, within the documented lateness (`docs/deploy.md`).

Vercel's execution log records success but not the response body, so the exact claim count isn't logged. The schedule's 23:09 time, the 23:15:23 call, and the run's timestamps agree.

## Part 2: approval from the inbox (not yet tested)

Steps:

1. Use a persona whose tool source has a read tool set to **Needs approval**.
2. Create a once-schedule whose instructions use that tool.
3. When the run shows "Waiting for you", approve it from the **Runs** inbox in another tab or device.
4. Confirm the run completes.

The persona used in part 1 has no tool source, and the request didn't allow adding one. The behaviour is covered by tests: `schedules-run` "pauses at the approval card …" and "approving later runs exactly that call once …", and the e2e "a run that waits for an approval shows in the sidebar and the inbox". It hasn't been run live yet.

## Earlier attempts (for the record)

- **[internal ref]:** the first save showed "Invalid cadence", because the date field was empty after typed entry. #83 now shows "Choose a date and time for a one-time schedule." and marks the field required.
- **[internal ref]:** the empty-date message was confirmed on production. The browser tool couldn't operate Chrome's native date picker, a tooling limit and not an app defect.

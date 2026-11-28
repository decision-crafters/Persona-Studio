# 012 live check (T064)

The owner's production deployment, with Vercel's scheduler and the real model, for quickstart "Live check".

**Status:** ~~part 1 passed (2026-11-14); **part 2 not yet tested**, so T064 stays open.~~ **Passed (2026-11-15):** part 1 (a scheduled run with a citation) and part 2 (approval from the inbox) both passed on production.

## Setup

- `CRON_SECRET` was set for production by the owner, and production redeployed (2026-11-14, about 21:45 UTC).
- Afterwards the tick route answered the app's own `401` without the secret. Every Vercel `tick` call from 21:45 UTC succeeded; the 95 earlier calls in the previous 24 hours failed while the secret was unset (`503 not_configured`).
- Production at the time of the run: `8215123` (#83), deployed 22:35 UTC.
- Clicks were done by OpenAI ([agent]) under the owner's one-time grant (Relay [internal ref]), with the owner signing in personally. The receipts are [internal ref], [internal ref], [internal ref] and [internal ref]. Server-side evidence was checked separately by Claude Code.

## Part 1: a scheduled run with a citation (passed)

| Step                                       | Evidence                                                                                                                                                                                                                                                                         | Result |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Once schedule saved                        | "T064 lighthouse once final" on an existing persona with one knowledge source, Once on 2026-11-14 at 18:09 America/New_York (23:09 UTC). The date was chosen with the calendar picker. It was created about 22:48 UTC; no Run now and no manual scheduler call ([internal ref]). | pass   |
| Vercel's scheduler called the tick         | `vercel schedules executions list tick`: execution `schx_4DP631BZPXB2210ESP6HXBZZRA`, invoked by the schedule, **succeeded at 23:15:23 UTC**. The previous call (23:00:23) was before the due time.                                                                              | pass   |
| The run started and completed              | The schedule card shows "Run 1 · Completed" and "No next run". The run's conversation is labelled "Scheduled run · T064 lighthouse once final · Run 1 · Completed", with message times of 18:15 Eastern (23:15 UTC), matching the 23:15:23 call.                                 | pass   |
| Grounded, cited answer from the real model | "The lamp was relit in 1923 [1]." Citation 1, "lighthouse.txt, ¶ 1–6", opens the source passage holding that sentence. "Grounded in 1 source"; model `ollama:gpt-oss:120b`.                                                                                                      | pass   |

The run started about 6 minutes after its time, on the next 15-minute call, within the documented lateness (`docs/deploy.md`).

Vercel's execution log records success but not the response body, so the exact claim count isn't logged. The schedule's 23:09 time, the 23:15:23 call, and the run's timestamps agree.

## Part 2: approval from the inbox (passed)

A free, no-sign-in, read-only public MCP server was added for this check, Cloudflare Docs (`https://docs.mcp.cloudflare.com/mcp`): its tools are marked `readOnlyHint`, so the app lists them as Read tools. Production at the time of the run was `9af9fc5` (#84), deployed 00:39 UTC; its app code is the same as part 1's `8215123` (#85 and #84 changed only a test and docs). Clicks by OpenAI under the owner's grant, with the owner signed in (receipt [internal ref]).

| Step                                   | Evidence                                                                                                                                                                                                                                                                                                                                     | Result |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Tool source and permission             | "Cloudflare Docs T064" added to the part 1 persona, no auth. `search_cloudflare_documentation` set to **Needs approval**; `migrate_pages_to_workers_guide` left Off.                                                                                                                                                                         | pass   |
| Once schedule saved                    | "T064 Cloudflare approval once", Once on 2026-11-14 at 19:39 America/New_York (2026-11-15 00:39 UTC). Pre-approval off, 24-hour approval deadline. No Run now and no manual scheduler call.                                                                                                                                                  | pass   |
| Vercel's scheduler called the tick     | Execution `schx_6PEE8R0NJGNVRXM90WTV1B12KP`, invoked by the schedule, **succeeded at 00:45:23 UTC**. The previous call (00:30:23) was before the due time.                                                                                                                                                                                   | pass   |
| The run paused for approval            | The Runs inbox shows "Run 1 · Waiting for you", scheduled 07:39 PM, approval deadline 24 hours later. The conversation's prompt and pending request show 07:45 PM (00:45 UTC), matching the call. The card names the exact request: Cloudflare Docs T064, `search_cloudflare_documentation`, Read, query "Cloudflare Workers cron triggers". | pass   |
| Approved once, then completed          | Approved from the inbox: the run showed Running, then "Run 1 · Completed". The tool card reads "Approved by you · 8:09 PM · completed" (01:09 UTC). The run resumed when it was approved, not on a later scheduler call, as designed.                                                                                                        | pass   |
| Grounded answer citing the tool result | The answer summarises Cron Triggers, scheduled handlers, configuration and UTC expressions. Citation T1 opens the captured tool result (the Cloudflare glossary passage on cron expressions and a Worker's scheduled handler). "Grounded in 1 source".                                                                                       | pass   |

**Follow-up (not a T064 blocker):** the answer showed **two identical, adjacent T1 citation chips** for one tool result. The citation works; it's a display duplication to look into separately.

## Earlier attempts (for the record)

- **[internal ref]:** the first save showed "Invalid cadence", because the date field was empty after typed entry. #83 now shows "Choose a date and time for a one-time schedule." and marks the field required.
- **[internal ref]:** the empty-date message was confirmed on production. The browser tool couldn't operate Chrome's native date picker, a tooling limit and not an app defect.

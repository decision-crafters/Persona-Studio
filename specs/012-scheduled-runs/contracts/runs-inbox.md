# Contract: UI for schedules and runs

## Schedules tab (`/personas/{id}/edit?tab=schedules`)

- **List**: each schedule shows its name, cadence in words ("Weekdays at 08:00, Europe/London")
  and state (Enabled / Disabled / "Paused after 3 failed runs"). It also shows the next run in
  local time, prefixed "about" on plans with jitter, and the last 5 runs (status, time, link).
- **Actions per schedule**: Run now, Edit, Enable/Disable (a switch with a visible label),
  Delete (a confirm dialog that says past runs are kept).
- **Form** (dialog):
  - name and instructions;
  - cadence picker: radio group with Every N hours / Daily / Weekdays / Weekly / Once, plus
    the fields each needs;
  - time zone: a select defaulting to the browser's zone;
  - approval deadline: hours;
  - daily cap: optional;
  - "Tools this schedule may use without asking": checkboxes for enabled read tools only,
    with the source name. Hidden, with an explanatory note, until the review flag passes. A
    changed tool shows "Needs review".
- **Notice** when `schedulerConfigured` is false: "Scheduled times won't run until
  CRON_SECRET is set on this deployment. Run now still works." It links to the deploy guide.

## Runs inbox (`/runs`)

- **Sections**:
  - "Needs you": `awaiting_approval`, soonest deadline first.
  - "Problems": `failed` and paused schedules.
  - "History": everything else, newest first, paginated.
- **Each row**: persona, schedule, status as text, the fixed reason sentence, time, the
  deadline when waiting, and "Open conversation".
- **Filters**: persona; status group.
- **Empty state**: "No runs yet. Put a persona on a schedule from its Schedules tab."

## Sidebar

A "Runs" link with a count badge of `awaiting_approval` runs. The accessible name reads
"Runs 2 waiting for you" (no comma, so it starts with the visible "Runs 2") when there are any. The count refreshes on navigation and every 60
seconds while the page is visible.

## Run conversation

- **Banner** above the transcript: "Scheduled run · {schedule} · {status}". While waiting:
  "Waiting for your approval until {local deadline}". It is a polite live region.
- **Pre-approved calls**: the card reads "Pre-approved by schedule {name}" instead of
  Approve/Decline, then shows the result as usual.
- **Expired calls**: the card reads "Expired, not run" and has no buttons.
- **Chat history list**: run conversations show a "Scheduled" label.

## Fixed reason sentences

| Reason                    | Sentence                                                        |
| ------------------------- | --------------------------------------------------------------- |
| `missed`                  | "Skipped: the app wasn't reachable at this time."               |
| `previous_active`         | "Skipped: the previous run was still going."                    |
| `daily_limit`             | "Skipped: this schedule's daily limit was reached."             |
| `rate_limited`            | "Skipped: too many scheduled runs this hour."                   |
| `did_not_finish`          | "Failed: the run didn't finish in time."                        |
| `needs_sign_in`           | "Failed: {source} needs you to sign in again." (links to Tools) |
| `provider_not_configured` | "Failed: add a model key in your deployment settings."          |
| `model_error`             | "Failed: the model couldn't answer."                            |
| `deadline_passed`         | "Expired: no answer before the deadline, nothing ran."          |
| `schedule_deleted`        | "Cancelled: the schedule was deleted."                          |
| `room_busy`               | "Skipped: the room was busy with another run or round."         |
| `stopped`                 | "Cancelled: you stopped the room's run."                        |
| `rooms_off`               | "Cancelled: Rooms was turned off."                              |
| `too_few_members`         | "Failed: the room had fewer than two members."                  |

## Accessibility (FR-027, SC-008)

- All controls are keyboard operable, and focus returns to the trigger after each dialog.
- Status changes are announced in polite live regions; status is shown in text, not colour
  alone.
- axe finds zero serious or critical violations on the tab, the inbox and a run conversation,
  at desktop and 360 px.

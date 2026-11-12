# Contract: schedule Server Actions

All actions live in `lib/server/actions/schedules.ts` and are wrapped in `withOwner`. They
are thin: they validate with zod in `lib/server/schedules/service.ts` and return the usual
`ActionResult` (`{ ok: true, data } | { ok: false, error: { code, message } }`). They are
found and tested by the owner-only route sweep.

| Action                    | Input                                                                                          | Result                                                                                         | Errors                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `listSchedules`           | `{ personaId }`                                                                                | `ScheduleDTO[]`                                                                                | `not_found`                                                                                              |
| `createSchedule`          | `{ personaId, name, instructions, cadence, timeZone, approvalDeadlineHours?, maxRunsPerDay? }` | `ScheduleDTO`                                                                                  | `invalid_input` (cadence, zone, once in the past, interval < 1 h, duplicate name), `not_found`           |
| `updateSchedule`          | `{ id, …same fields }`                                                                         | `ScheduleDTO`; `next_run_at` recomputed from now                                               | as above                                                                                                 |
| `setScheduleEnabled`      | `{ id, enabled }`                                                                              | `ScheduleDTO`; enabling clears `paused_reason`, resets the streak and recomputes `next_run_at` | `not_found`                                                                                              |
| `deleteSchedule`          | `{ id }`                                                                                       | `{ id }`; queued runs are cancelled, past runs kept                                            | `not_found`                                                                                              |
| `runScheduleNow`          | `{ id }`                                                                                       | `{ runId }` (`occurrence = manual:{id}`)                                                       | `limit_exceeded` (daily cap or rate limit), `conflict` (an active run exists), `not_found`               |
| `setSchedulePreapprovals` | `{ id, toolIds[] }`                                                                            | `ScheduleDTO`                                                                                  | `invalid_input` (a tool isn't read, isn't the persona's, or is drifted), `forbidden` (review not passed) |
| `listRuns`                | `{ filter?: 'needs_you' \| 'problems' \| 'all', personaId?, cursor? }`                         | `{ runs: RunDTO[], next? }`                                                                    | none                                                                                                     |
| `countRunsNeedingOwner`   | none                                                                                           | `{ count }`                                                                                    | none                                                                                                     |

## DTOs

```text
ScheduleDTO {
  id, personaId, name, instructions, cadence, timeZone,
  approvalDeadlineHours, maxRunsPerDay | null,
  enabled, pausedReason | null, nextRunAt | null (ISO),
  preapprovals: { toolId, toolName, sourceName, state: "active" | "needs_review" }[],
  schedulerConfigured: boolean          // CRON_SECRET present; false shows a notice
}

RunDTO {
  id, scheduleId | null, scheduleName, personaId, personaName,
  status, reason | null, reasonText | null,   // fixed, human-readable
  scheduledFor, startedAt | null, finishedAt | null,
  approvalDeadline | null, conversationUrl | null
}
```

DTOs never include `CRON_SECRET`, tool credentials or provider text.

## Validation

- **`name`**: 1–80 characters, unique per persona, case-insensitive.
- **`instructions`**: 1–4,000 characters.
- **`timeZone`**: in `Intl.supportedValuesOf('timeZone')`.
- **`cadence.at`**: `HH:MM` 00:00–23:59.
- **`weekly.days`**: a non-empty set of 0–6.
- **`every_hours.hours`**: 1–24.
- **`once.at`**: in the future, in the zone.
- **`approvalDeadlineHours`**: 1–168.
- **`maxRunsPerDay`**: 1–24 or null.

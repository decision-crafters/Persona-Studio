# Contract: the scheduler tick

## Route

`POST /api/schedules/tick` (`app/api/schedules/tick/route.ts`), with `maxDuration = 300` and
the Node runtime.

## Callers

- **Vercel**: a static path schedule in `vercel.json`:

  ```json
  {
    "schedules": {
      "tick": { "schedule": "*/15 * * * *", "path": "/api/schedules/tick" }
    }
  }
  ```

  Fallback for accounts without `schedules`: the legacy `"crons": [{ "path":
"/api/schedules/tick", "schedule": "*/15 * * * *" }]`.

- **Self-hosting**: any scheduler that sends
  `POST /api/schedules/tick` with `Authorization: Bearer $CRON_SECRET`, at least every 15
  minutes.

## Authentication

| Request                                         | Response                                  | Effect        |
| ----------------------------------------------- | ----------------------------------------- | ------------- |
| `CRON_SECRET` unset                             | `503 {"error":{"code":"not_configured"}}` | None          |
| Missing or wrong bearer (constant-time compare) | `401 {"error":{"code":"unauthorized"}}`   | None          |
| Valid bearer                                    | `200` with the summary below              | Runs one tick |

The route never uses the owner session, and never reads a body or query string. The
`Authorization` value is redacted from logs (SR10). It is listed in
`tests/integration/route-sweep.test.ts` `PUBLIC_ROUTES` with the reason "machine-to-machine
bearer; schedules-tick-forgery.test.ts".

## One tick, in order

1. **Lease cleanup**: `running` runs past `lease_until` become `failed: did_not_finish`.
2. **Expiry sweep**: `awaiting_approval` runs past `approval_deadline` become `expired`. Their
   pending calls are declined, and the message parts are rewritten to "Expired, not run"
   (R8).
3. **Claim** (one transaction per schedule), for each enabled schedule with
   `next_run_at <= now`:
   - Compute the due occurrences since the last one. The newest within the grace window is a
     candidate; older ones become `skipped: missed`, at most 24 rows (R5).
   - If the schedule has an active run, the candidate becomes `skipped: previous_active`.
   - Else, if the daily cap is reached, it becomes `skipped: daily_limit`.
   - Else, if the `scheduled_run` rate limit is exhausted, it becomes `skipped: rate_limited`.
   - Else it is inserted as `queued`, with `ON CONFLICT (schedule_id, occurrence) DO NOTHING`.
   - Then `next_run_at` advances with `WHERE next_run_at = $old` (R4).
4. **Failure streak**: update it, and auto-pause at 3 (FR-016).
5. **Dispatch**: send each newly `queued` run to `enqueueScheduledRun`. Inline mode uses
   `after()`, at most 3 concurrent. Queue mode publishes to the `scheduled-run` topic.

Response body (counts only, no ids or names):

```json
{
  "ok": true,
  "claimed": 2,
  "skipped": 1,
  "expired": 0,
  "failed": 0,
  "paused": 0
}
```

## executeScheduledRun(runId)

1. Conditional `queued → running`, setting `started_at` and `lease_until`. If no row changed,
   it returns: another delivery won.
2. Create the conversation (title "Scheduled · {schedule_name} · {local date}",
   linked as the run's `conversation_id`).
3. `runChatTurn` with the instructions as the user message (`metadata.trigger = 'schedule'`),
   `AbortSignal.timeout(240_000)`. Read the stream to the end.
4. Set the outcome from the database:
   - a pending `tool_calls` row for the message gives `awaiting_approval`, with
     `approval_deadline` set;
   - else a message status of `complete` gives `completed`;
   - else `failed`, with the mapped reason.
5. Errors map to fixed reasons only: `needs_sign_in`, `provider_not_configured`,
   `model_error`, `did_not_finish`. Provider text is never stored.

## Optional queue consumer

`app/api/queues/scheduled-run/route.ts` follows the knowledge-ingest consumer:
`handleCallback`, with a payload of `{ runId }` only, fetched with the deployment's token
(threat-model S5 pattern). It calls `executeScheduledRun`, which is idempotent through
step 1.

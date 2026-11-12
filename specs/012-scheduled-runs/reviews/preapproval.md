# Schedule pre-approval review (012 FR-021, FR-022; amends roadmap C-11; Q14)

Pre-approved read tools stay off (`SCHEDULE_PREAPPROVAL_REVIEWED = false` in
`lib/server/mcp/policy.ts`) until **Outcome** below says `passed`. A test
(`tests/unit/mcp-policy.test.ts`) ties the literal to this record: it may be `true` only
while the record says `passed`. Nothing in the environment, the database or content can
switch it on. Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** in a scheduled run, a tool the owner pre-approved for that
schedule runs without an approval card. Each such call is recorded on `tool_calls` with
`decided_by = 'schedule'` and the schedule's id, and its part in the conversation says
"Pre-approved by schedule {name}". Everything else is unchanged: every other call still waits
for the owner's card.

| PR      | Part                                                                    | Touches approval / memory / tools?         |
| ------- | ----------------------------------------------------------------------- | ------------------------------------------ |
| #58     | 1: `schedule_tool_preapprovals`, `tool_calls.decided_by`, `schedule_id` | schema only                                |
| #60     | 3: scheduled runs as unattended chat turns (every call pauses)          | runs pause at the card (no change to C-11) |
| this PR | 5: `scheduleApprovalFor`, `insertAutoCall`, `setSchedulePreapprovals`   | **yes, tool permission (needs review)**    |

**Threat-model rows covered** ([threat-model.md](../threat-model.md)):

- **SR5:** pre-approval reaches beyond its scope (a write or unknown tool, another schedule, a
  normal chat, a tool whose definition changed).
- **SR6:** a pre-approved call runs twice.
- **SR7:** planted text in an unattended run causes a write, an accepted memory or a persona
  change.

## What the reviewer should confirm

1. **Only read tools, only that schedule's runs** (SR5). `scheduleApprovalFor` approves a
   call only when the tool is `read`, exposed (enabled source, not drifted, permission
   needs-approval), its live fingerprint equals the one stored when it was pre-approved, and
   the literal is on. Otherwise it returns exactly what `approvalFor` returns.
   `approvalFor` and the "automatic is refused" test are unchanged
   (`tests/unit/mcp-policy.test.ts`).
2. **The set is built on the server from the run's own row** (SR5). `loadChatTools` looks up
   `scheduled_runs` by the conversation id, then that run's schedule and its pre-approvals.
   A normal chat has no run row, so nothing is pre-approved there, whatever the client sends
   (`schedules-preapproval.test.ts`: normal chat, another schedule's run, forged fields).
3. **Writes can't be pre-approved and always pause** (SR5). `setSchedulePreapprovals` refuses
   a write, unknown, drifted, disabled or other persona's tool. A row forced into the table
   is still refused at call time.
4. **A changed tool stops applying** (SR5). A pre-approval granted for an older definition
   pauses at the card; a live definition change hides the tool. Both show "Needs review".
5. **At most once** (SR6). A pre-approved call is inserted as `running` with
   `ON CONFLICT DO NOTHING`. Only the request that inserted it runs the tool; a concurrent or
   replayed execute gets the stored result or an error (`insertAutoCall` tests).
6. **Planted text gets no further** (SR7). With an obedient model, a planted passage asking
   for a write gets a card and the run waits; a pre-approved tool's result planting a memory
   gets only a proposal; the persona's identity and boundaries don't change
   (`schedules-injection.test.ts`).
7. **Removal checks** for SR5 and SR6 are in
   [removal-checks.md](../../009-security-hardening/reviews/removal-checks.md).

## Accepted risks

- **Arguments can carry data out (Grok review, 2026-11-12).** A pre-approved read tool still
  receives whatever arguments the model chooses, so planted text could make it put
  something from the conversation into a lookup query sent to that tool's server. This
  comes with letting any tool run without a card. It is limited to read tools the owner
  chose for one schedule, on servers the owner connected. Every call is recorded
  (`decided_by = 'schedule'`) and shown in the conversation. Pre-approve only tools whose
  server you trust with what the persona knows.

## Record

| Field    | Value                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------- |
| Author   | Claude Code (Opus 5.5), an agent, working in the owner's repository                                   |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they're different |
| Reviews  | _the PR link and time of the owner's review go here_                                                  |
| Findings | _none yet_                                                                                            |
| Outcome  | **pending**                                                                                           |
| Date     | _set when the outcome changes_                                                                        |

When the owner's review passes: add its link and any findings with their resolution above,
set Outcome to `passed` with the date, and in the same PR set
`SCHEDULE_PREAPPROVAL_REVIEWED = true`.

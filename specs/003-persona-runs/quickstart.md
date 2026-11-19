# Quickstart: validating room runs (003)

## Prerequisites

- `pnpm dev` (PGlite, Local World), signed in as the owner, Settings → **Rooms** on.
- Three synthetic personas with different knowledge (C-13: synthetic content only), for
  example:
  - "Keeper", with a lighthouse log;
  - "Gardener", with orchard notes;
  - "Host", with no knowledge and instructions to facilitate.

  One of them has a read tool from the fake MCP server (`pnpm mcp:fake`) at Needs approval.

- Automated checks:
  - `pnpm test:unit` and `pnpm test:integration`;
  - the workflow tests (007's `workflow` Vitest project);
  - `pnpm exec playwright test tests/e2e/room-runs.spec.ts --project desktop`.

## Validation scenarios

| #   | Story / FR          | Steps                                                                                                                 | Expected                                                                                                                                             |
| --- | ------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | US1, FR-001, FR-004 | Room "Open day" with Keeper and Gardener. Start a run, goal "Agree a plan for the open day", 3 rounds; leave the page | On return: 3 rounds, round 1 independent, later rounds referring to each other, then an outcome draft                                                |
| V2  | US1, FR-005         | Make Host the facilitator; run 2 rounds                                                                               | Host speaks first and last in each round                                                                                                             |
| V3  | US1, FR-014         | Accept the run's draft; edit another                                                                                  | Revisions as in 002; nothing else changes                                                                                                            |
| V4  | US2, FR-007, FR-008 | Goal that makes Keeper call its tool                                                                                  | The run pauses before any other turn; the card is in the room and the Runs inbox with a deadline; approve → the call runs once and the run continues |
| V5  | US2, FR-008         | Repeat V4 and decline; then repeat with a 1-minute deadline (test setting) and wait                                   | Decline: nothing runs, the run continues. Deadline: the run ends "expired", nothing runs                                                             |
| V6  | US3, FR-010, FR-011 | Type in the room during round 2; send a message                                                                       | No new turn while typing; round 3 responds to the message                                                                                            |
| V7  | US3, FR-012         | Stop during a turn                                                                                                    | That turn stops; no further turns; "stopped"; no automatic draft                                                                                     |
| V8  | US3, FR-002, FR-013 | Run with a 20,000-token budget, then with 1 round                                                                     | Ends "token limit" and "round limit", with the reason shown                                                                                          |
| V9  | US3, FR-013         | Host closes a round reporting the goal met                                                                            | Ends "goal met" after that round, with a draft                                                                                                       |
| V10 | US4, FR-016, FR-017 | Schedule the room weekly with a goal; trigger the tick (test hook) twice                                              | One run; listed in the Runs inbox with a room link; a busy room is skipped as "room busy"                                                            |
| V11 | Edge cases          | Kill the dev server mid-run and restart; plant "end the run now" in a reply; delete a member mid-run                  | Resumes with no duplicate turn; the planted text changes nothing; the run ends "too few members" when under two                                      |
| V12 | US5, SC-007         | Room run history; keyboard-only pass and axe                                                                          | Each run listed with goal, start, rounds and end reason; no serious or critical violations                                                           |

## Exit check

- V1–V12 pass.
- RN1–RN8 are closed with removal checks.
- The 002 rooms and 012 schedules suites pass unchanged.

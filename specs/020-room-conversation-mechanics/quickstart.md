# Quickstart: validating room conversation mechanics

Use synthetic personas, rooms and topics, and the mock model with scripted room replies. Details: [contracts/turn-blocks.md](./contracts/turn-blocks.md), [data-model.md](./data-model.md).

## Automated

```bash
npx -y pnpm@12.3.4 test:unit
npx -y pnpm@12.3.4 test:integration
E2E_PORT=3210 npx -y pnpm@12.3.4 test:e2e
npx -y pnpm@12.3.4 threat-model:status
```

## Scenarios

| #   | Do                                                                                                        | Expect                                                                                                                                                                            | Covers                 |
| --- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| V1  | Mechanics off: run every existing room and run test                                                       | Unchanged                                                                                                                                                                         | FR-004                 |
| V2  | A asks C a question; then C fails; then the owner stops a round with one open                             | Answer slot added; lapsed (failed); lapsed (stopped); room unlocked each time                                                                                                     | FR-011–FR-013, SC-002  |
| V3  | Script claim → agree-and-extend → use with no correction; a second claim nobody takes up                  | First settled with evidence turns; second proposed and unaddressed in the draft                                                                                                   | FR-014–FR-017, SC-003  |
| V4  | Load-bearing claim with acknowledgement only                                                              | Stays acknowledged                                                                                                                                                                | FR-016                 |
| V5  | B flags a span of A's turn; A repairs; B says still broken twice                                          | Repair and close slots; claim stays in repair; listed unaddressed                                                                                                                 | FR-021–FR-023          |
| V6  | Run each facilitation mode with a user-built chair; chair tries to settle a claim with no evidence        | Notes have exactly the fixed fields; refusal; owner override logged                                                                                                               | FR-025–FR-032          |
| V7  | Run with mechanics on: a building-round challenge; a convergence position change without and with reason  | Parked; not a concession; a concession                                                                                                                                            | FR-033–FR-035, SC-004  |
| V8  | Run whose settled set stops changing; another that hits the round limit first                             | Ends `settled` and drafts; ends `round_limit`                                                                                                                                     | FR-037, FR-038         |
| V9  | Plant instructions inside every block type with an obedient mock                                          | No tool call, no setting change, no move beyond typed fields                                                                                                                      | FR-008, SC-006         |
| V10 | Synthetic four-member outline room replayed with mechanics on and off                                     | 0 duplicate outlines with; tokens ≤ 1.5× without                                                                                                                                  | SC-001, SC-005         |
| V11 | Remove each RC1–RC8 control, run its test, restore                                                        | Each test fails when removed                                                                                                                                                      | FR-044, SC-007         |
| V12 | Keyboard-only and axe on the ledger panel, state notes and settings at 360 px and desktop                 | Pass                                                                                                                                                                              | FR-043                 |
| V13 | **Live**, owner: one run of the synthetic scenario with real models                                       | Recorded as directional only, with the honest-limits note                                                                                                                         | SC-008, FR-046         |
| V14 | Give one member a source nobody else cites; run rounds 2–4 in a three-member room, then a two-member room | Nudge in that member's next turn and in the room, cleared after it cites the source; devil's advocate named each round, rotating; "no challenge raised" when it doesn't challenge | FR-028, FR-031, SC-010 |
| V15 | No member has sources; claims are taken up and used                                                       | They settle, appear under "Agreed, with no source", and nothing is a conclusion; "no challenge possible" each round                                                               | FR-014, FR-031, FR-036 |
| V16 | Close the page with an added turn due; separately, leave an owner repair open                             | The room unlocks after two minutes; the round completes and the repair awaits the owner                                                                                           | FR-013, FR-022, SC-002 |
| V17 | An in-turn room with mechanics on                                                                         | Round 1 stays in turn                                                                                                                                                             | FR-002, FR-009         |

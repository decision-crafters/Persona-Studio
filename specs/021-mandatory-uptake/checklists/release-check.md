# Release Check: Mandatory uptake in rooms

**Feature**: [spec.md](../spec.md)

## Automated (T029), 2026-11-30, branch `feat/021-pr5-release` on `f6e9706`

| Check                                           | Result                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| format, typecheck, lint, design, build, licence | pass                                                                                                            |
| unit                                            | 1041 passed                                                                                                     |
| integration                                     | 1137 passed                                                                                                     |
| workflow                                        | 24 passed                                                                                                       |
| e2e                                             | 61 passed, 43 skipped                                                                                           |
| `threat-model:status`                           | UP1–UP6 closed; fails only on AC3 and AC6 (019, waiting for T053)                                               |
| removal checks                                  | 33 for UP1–UP6, all recorded (24 with PR5a, 9 on 2026-12-01 correcting UP3 and covering a run's rounds for UP6) |

| Success criterion | Evidence                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------- |
| SC-001            | `room-uptake-replay.test.ts`: 8 of 8 due replies, one correction, one outline (scripted) |
| SC-002            | `room-uptake.test.ts`: every invalid header saved, noted, round complete                 |
| SC-003            | `room-uptake-grounding.test.ts`                                                          |
| SC-004            | every room and run test, with uptake off                                                 |
| SC-005            | removal checks                                                                           |
| SC-006            | T031, below                                                                              |

SC-001 is scripted. It shows the mechanism, not that real models stop writing parallel outlines.

## Owner's recorded reviews

- #54 (grounding), 2026-11-30.
- #58 (the banner rule, FR-019), 2026-11-30.

## Owner, live (T031, V13): not done

Use a room with made-up content. Record: the models, the number of due replies, how many had a valid uptake, which notes appeared, and any corrections. Directional only; no threshold.

- [ ] Run and recorded
- [ ] T030 (on for new rooms) decided from it

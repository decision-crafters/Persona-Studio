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

## Live (T031, V13): first trial, 2026-12-01

Run and reported by an agent on the owner's behalf, in a new room with made-up content and uptake on before the first message. The counts below are corrected: the first speaker of a Discuss round is due too. Nothing from the room's text is kept here. One room, so directional only (SC-006).

|                            | Round 1 | Round 2 | Total  |
| -------------------------- | ------- | ------- | ------ |
| due                        | 4       | 4       | 8      |
| finished (one was stopped) | 4       | 3       | 7      |
| valid uptake recorded      | 2       | 3       | 5 of 7 |
| with text in the reply     | 2       | 2       | 4 of 7 |
| with no "unsupported" note | 1       | 0       | 1 of 7 |

- **Models:** Deepseek V4 Pro 0813, GPT-OSS 120B, Gemma 4 31B, Mistral Large 4.
- **Notes:** `unsupported-move` 4, `too-long` 2, `no-reply-text` 1. Corrections: none.
- **Conversation:** no new outlines in either Discuss round; members built on one idea. One challenge, no concession.
- **Members had no sources**, so #24 kept two from outlining, and no agreement could be supported. A second trial gives each a small source.
- **Stopped reply:** cause unknown (no logs were kept). The 50-second turn limit, or the page closing, are possible.

**Changed after it:** limits of 600 and 800 characters (were 300 and 400); an empty reply records no uptake and lets nothing stand; only a member with no covering sources is told to ask or concede.

## Live: second trial, 2026-12-01

Run and reported by an agent on the owner's behalf, in a new room with made-up content: one member with tools only (You.com and Context7, every call approved by the owner), two with a small note, one with nothing. Counts corrected: labels sat between two replies, and the report gave several to the reply before. A stopped reply keeps no uptake (checked in code), the states fit the corrected reading, and production's log agrees with the three banners. Nothing from the room's text is kept here. One room, so directional only (SC-006).

|                                  | Round 1 | Round 2 | Total  |
| -------------------------------- | ------- | ------- | ------ |
| due                              | 4       | 4       | 8      |
| finished (two were stopped)      | 3       | 3       | 6      |
| valid uptake recorded, with text | 2       | 3       | 5 of 6 |
| with no "unsupported" note       | 2       | 3       | 5 of 6 |

- **Models:** Deepseek V4.1 Flash, MiMo V2.6 Flash, Hy 4, GPT-OSS 120B.
- **Notes:** `quote-not-found` 1. Corrections: none. Let stand 3, unconfirmed 2.
- **Grounding:** no member got a citation to what another had looked up. Every chip opened its own passage or result.
- **The member with no sources** challenged and asked; it asserted nothing as supported.
- **The two stopped replies** were one model's. The log leaves about 52 seconds for a quick reply and one turn cut off at 50, so the limit is the likely cause.
- **Compared with the first:** 4 of 7 to 5 of 6 valid with text, and 1 of 7 to 5 of 6 without the note. Models, sources and fixes all changed together, so this can't say which did it.

**Changed after it:** room turns may take 280 seconds (was 50); a label is inside its reply, under the name. Citations lost across approvals, found here, are fixed separately (#69).

- [x] Run and recorded
- [x] Second trial (2026-12-01; two members had a source, one had tools, one had none)
- [x] T030 (on for new rooms): decided by the owner on 2026-12-01, after the turn limit and the labels (#70) were live. It rests on two single rooms, which is a judgement, not proof

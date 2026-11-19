# Research run grant review (007 research R4; amends roadmap C-11; Q14)

Run grants stay off (`RESEARCH_RUN_GRANT_REVIEWED = false` in `lib/server/mcp/policy.ts`)
until **Outcome** below says `passed`. A test (`tests/unit/research-grant.test.ts`) ties
the literal to this record: it may be `true` only while the record says `passed`. Nothing
in the environment, the database or content can switch it on. Only a PR that links the
passed review may change it.

## Scope

**What changes when it's on:** when the owner starts a research run, they may grant its one
search tool: "Allow up to N calls to `<tool>` in this run", where N is the run's search
limit. The run then calls that tool without a card, up to N times, for that run only.
Everything else is unchanged: chat, schedules and every other tool still wait for a card,
and the tool's saved permission is never changed.

| PR      | Part                                                                                                        | Touches approval / memory / tools?      |
| ------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| #132    | PR2b: the engine; runs refuse any tool that isn't a stored read+auto tool                                   | no (no tool runs without a card)        |
| this PR | PR3: `researchSearchTool`, `runGrantApplies`, grant handling in `startResearchRun` and in every search step | **yes, tool permission (needs review)** |

## What the reviewer should confirm

1. **One tool, one run, bounded.** A grant names one search tool; the run is given exactly
   three tools (that search tool, `read_page`, `take_note`). Each search spends one unit of
   the run's search budget through a conditional update, so the grant can't exceed N, even
   with concurrent or replayed steps (RR1).
2. **Never a write tool.** `researchSearchTool` offers only exposed read or unknown tools;
   write, switched-off, disabled-source or drifted tools are refused, with or without a grant.
3. **A changed tool loses the grant.** The tool's fingerprint is stored when granted; every
   search re-checks `runGrantApplies` (eligible, same fingerprint, gate on) and fails the run
   if it no longer holds.
4. **The saved permission is unchanged,** and nothing outside the run can use the grant.
5. **Explicit consent.** Without `grant: true` from the owner's start action, a tool that
   needs a grant is refused (`invalid_input`). While this gate is off, every grant is refused
   (`grant_not_reviewed`).

Threat-model rows (written in PR8, T061): RR1 (budget overrun), RR7 (a grant broader than
one run).

## Record

| Field    | Value                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they're different                                            |
| Reviews  | [Owner's Q14 comment review on #133](https://github.com/decision-crafters/Persona-Studio/pull/133#issuecomment-7019088100), recorded after merge |
| Findings | None. The comment accepts all five points above, as built                                                                                        |
| Outcome  | **passed**                                                                                                                                       |
| Date     | 2026-11-19                                                                                                                                       |

The review passed: the follow-up PR to #133 added the link above, set Outcome to
**passed**, and switched `RESEARCH_RUN_GRANT_REVIEWED` to `true` in the same change.

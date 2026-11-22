# Artifact proposal review (011 US2, C-11; Q14)

Persona artifact proposals stay off while `ARTIFACT_PROPOSALS_REVIEWED = false` in
`lib/server/mcp/policy.ts`. It may be `true` only while **Outcome** below says `passed`.
A test (`tests/unit/artifact-proposals-gate.test.ts`) ties the literal to this record.
Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** a persona in chat can call `propose_artifact` or
`propose_artifact_revision`. Each call writes only an `artifact_proposals` row
(`proposed`) and shows a card. Approving the card creates `v1` or `vN+1` once.
Declining writes no artifact version. External MCP write tools are unchanged: approving
them does not create an artifact.

| PR   | Part                                                                                   | Touches approval / tools? |
| ---- | -------------------------------------------------------------------------------------- | ------------------------- |
| #177 | PR1: schema and owner-scoped repository                                                | no                        |
| #180 | PR2: browse, owner upload, compare, restore, download, delete                          | no                        |
| this | PR3: proposal tools, the approval card, and `decideArtifactProposal`; behind this gate | **yes (needs review)**    |

## What the reviewer should confirm

1. **A proposal writes no artifact.** `propose_artifact` and `propose_artifact_revision`
   insert only `artifact_proposals` with status `proposed`. The artifact and its version
   appear only after Approve.
2. **Decline writes nothing.** The proposal becomes `declined`. No version is created.
3. **Approve runs once.** The decision claims `proposed` with one conditional update.
   A second approve, including a concurrent one, does not create another version.
4. **The bytes match the card.** Approve hashes the stored proposal file and refuses
   if it differs from the hash shown when the card was created.
5. **A stale revision does not overwrite.** If the artifact's current version is no
   longer the `base_version` on the card, approve does not write a version and tells
   the owner to propose the revision again.
6. **A reply cannot flood proposals.** At most three artifact proposals are accepted
   in one reply, counted before any await, including a reply resumed after another card.
   Text planted in knowledge or the message cannot raise that cap.
7. **A revision stays inside the persona.** `propose_artifact_revision` refuses an
   artifact that is not that owner's and that persona's text artifact.
8. **Approving an external MCP write tool does not create an artifact.** Files enter
   Artifacts only through these proposal tools or an explicit Save to Artifacts action.

## Record

| Field    | Value                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ                                       |
| Reviews  | #182, the owner's [comment review](https://github.com/decision-crafters/Persona-Studio/pull/182#issuecomment-7073848462) (2026-11-21) |
| Findings | The owner accepted all 8 points with no changes                                                                                       |
| Outcome  | **passed**                                                                                                                            |
| Date     | 2026-11-21                                                                                                                            |

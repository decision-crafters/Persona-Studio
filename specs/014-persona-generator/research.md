# Research: Persona Generator (014)

**Date**: 2026-11-22

## R1. Reuse Rooms (002) and room runs (003)

- **Decision**: The workshop is a 002 room whose work happens as a 003 room run. No second turn-taking engine.
- **Rationale**: 002 already seats 2–5 members, has a facilitator, and forbids a room outcome from changing a persona. 003 already runs rounds, includes the owner's mid-run messages, pauses for tool approvals, stops on request, and ends on a round limit. Four workshop members fit the 2–5 limit. Building a parallel interviewer would fork those rules.
- **Dependency**: Implementation PRs start after 003 is implemented on `main`. 002 is already verified.
- **Consequence**: Accepting a workshop room's 002 outcome still does not create a persona (FR-018). The generator approval card is a separate path.

## R2. Validity is the existing parse, tightened

- **Decision**: A draft is valid only when `parsePersonaFile` (or an equivalent call on the same contract) succeeds and `unsupported` is empty. The feature does not add a second schema.
- **Rationale**: The published contract in `docs/persona-format.md` is already what import uses. The parser is deliberately lenient: unknown or out-of-range fields are skipped and listed, and an import can still proceed. For this feature, "it would have imported after dropping fields" is not good enough. Treating any unsupported entry as a failure matches the owner's definition of valid.
- **Limits (unchanged)**: `name` 1–80 required; `identity` ≤140; `backstory` ≤4000; `voiceGuide` ≤2000; `values` ≤12×80; `boundaries` ≤20×300; `warmth` and `directness` integers 0–100; optional `accent` (`#rrggbb`) and `avatarPreset` (0–63); format `persona-studio.persona`, formatVersion 1; file size cap as for import (256 KB). Empty or omitted boundaries receive the existing default hard boundaries at create time. Memories are never imported and are not part of a proposal.
- **Consequence**: Unknown keys such as `systemPrompt` or `instructions`, wrapper text (fences, trailing prose), and out-of-range values block Approve until the owner edits them away or a later proposal is clean.

## R3. Structured fields, overflow into knowledge, no instructions field

- **Decision**: The created persona uses only the existing structured fields. Anything that does not fit those limits is proposed as Markdown or plain-text knowledge files on the same card (Q27, owner 2026-11-22). There is no new free-form instructions field.
- **Rationale**: Identity fields go unfenced into the system prompt. Knowledge passages are already fenced as reference. Overflow is therefore safer as knowledge, and weaker as instruction — the card must say that, so the owner is not surprised. A new instructions field would change the instruction boundary and would need its own 009 rows and Q14 review; it is out of scope.
- **Consequence**: A draft that introduces an instructions or system-prompt field is invalid (FR-007, FR-009).

## R4. The approval card and the reviewed gate (Q14)

- **Decision**: `propose_persona` writes only a `persona_proposals` row and shows a card. `decidePersonaProposal` is the only path that creates a persona (and, when present, attaches knowledge files). Both sit behind `PERSONA_PROPOSALS_REVIEWED`, a literal that defaults to `false`, the same pattern as `ARTIFACT_PROPOSALS_REVIEWED` and the other proposal-tool gates. PR3 is the Q14 slice. A later PR, after the owner's recorded review, turns the gate on and ties the literal to the review record.
- **Rationale**: Creating a persona is a lasting change (Constitution IV, C-02, C-11). Other persona-initiated writes in this product already use a proposal row, a card, a conditional claim, and a reviewed gate. Reusing that pattern keeps one approval language for the owner.
- **Consequence**: While the gate is off, the tool is not offered and decide is refused (SC-008). Editing on the card re-validates immediately before save (FR-011). Double approve, approve-after-decline, and a second propose while a card is open do not create a second persona (edge cases).

## R5. Seeding the workshop (Q26, owner 2026-11-22)

- **Decision**: On first workshop use (and on standalone builder use if the builder is missing), seed four ordinary owner-owned personas with workshop roles — Workshop Builder (facilitator), Workshop Spark (ideas), Workshop Ground (reality check), Workshop Continuity (consistency) — plus a "Persona workshop" room template. Names are product copy, written from scratch. None is named Quill. If a slug is already taken by the owner, pick a free slug and do not overwrite. A reset action restores the shipped souls and the default membership. The owner may edit souls or change membership within 2–5 members.
- **Rationale**: Preinstalled behaviour has to live in the owner's library so it follows existing scoping, export, and delete rules. Shipping private or domain-specific setups would break C-13 and 002's rule against domain-specific room examples.
- **Consequence**: Seed personas are real personas. Tests and docs use only the synthetic souls. Each new workshop start must not mix a previous draft's messages into the new run (FR-004).

## R6. Votes, the round limit, and the standalone path (Q24, Q25, Q29, owner 2026-11-22)

- **Decision**: Workshop members record `accept` or `request_changes` through `record_workshop_vote`. That tool is cardless (it does not create a persona). In a workshop run, `propose_persona` is refused until every current member has accepted the current draft, unless the run has already ended on a limit. Default limit is 6, range 1–20 (003; Q24). When the limit is hit without full agreement, a draft may still be proposed, with disagreements listed; the owner may approve a valid draft, decline, or start again. In a one-to-one builder chat, votes are not required.
- **Rationale**: "Every member and the owner accept" is two different acts. Members vote; the owner decides on the card. If the builder could attest to votes, a planted reply could forge agreement. 003 already caps rounds; reusing that cap avoids a second limiter. The standalone path is an explicit owner request, so the vote rule must not block it.
- **Consequence**: v1 workshop tools are `record_workshop_vote`, `propose_persona` (builder), and `report_goal_met` (builder, 003). Other tools stay off unless the owner enables them later (Q29, owner 2026-11-22).

## R7. Create-only, origin `generator` (Q28, owner 2026-11-22)

- **Decision**: v1 only creates a new private persona. The first version's origin is a new `persona_version_origin` value, `generator`. There is no target persona id on the proposal.
- **Rationale**: Revising an existing persona from the workshop is a soul change with a before/after diff (Constitution IV) and is a larger scope than the owner asked for now. Import already uses origin `import`; a distinct `generator` origin keeps those paths auditable.
- **Consequence**: Overwrite, merge, and "update this persona from a new prompt" are out of scope for v1.

## R8. C-13 and untrusted input

- **Decision**: Every example, seed soul, screenshot, and test fixture in this repository is synthetic and written from scratch. The owner's pasted prompt, and every workshop reply, is untrusted data. Neither can skip the card, flip the gate, vote as another member, or create a persona directly.
- **Rationale**: C-13 forbids private brand records, deploy URLs, keys, and registry content in the public repo. Identity fields of the created persona will later sit unfenced in a system prompt, so the owner's review of the card is the control for what those fields say.
- **Consequence**: Quickstart and e2e use a made-up coastal trail guide ("Piper"), not any private example. Injection tests are part of the polish PR (PG1, PG5, SC-006).

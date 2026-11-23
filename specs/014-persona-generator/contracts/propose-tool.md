# Built-in tools: Persona Generator (014)

Wired in the chat / room-run turn, behind `PERSONA_PROPOSALS_REVIEWED` for `propose_persona`. Both tools write only proposal or vote rows. Neither creates a persona. Both are cardless in the C-11 sense: they do not themselves mutate a persona, knowledge, memory, or schedule. The owner's decision on the approval card is the approval (Q14).

While the gate is off, `propose_persona` is not offered and a direct call is refused.

## `record_workshop_vote`

Offered to current members of a workshop run only (not in a standalone one-to-one chat).

```text
record_workshop_vote({ decision: 'accept' | 'request_changes', reason?: string })
```

- Records the speaking persona's vote for the current run (and current draft hash, when one exists).
- A later call from the same member replaces their earlier vote.
- A member cannot vote as another member. The persona id is taken from the turn, never from the arguments.
- `reason` is required when `decision` is `request_changes`.
- Does not start or end the run, and does not show an approval card.

## `propose_persona`

Offered to the Workshop Builder (the seed builder role) in a workshop run and in a one-to-one chat with that persona. Not offered to the helpers in v1.

```text
propose_persona({
  persona: PersonaDraftFields,
  knowledgeFiles?: PersonaDraftKnowledgeFile[]
})
```

- Validates the draft with the existing persona parse. Stores the draft and the unsupported list. Sets `is_valid` only when the parse succeeds and the unsupported list is empty.
- In a workshop run: refused unless every current member has `accept` on the current draft, or the run has already ended on a limit. Copies disagreements onto the proposal.
- In a one-to-one chat: vote rules do not apply.
- If the run already has a `proposed` row, that row is updated; a second pending save is not created.
- Shows the approval card on the assistant message. Creates no persona and no knowledge source.
- Rate: `persona_proposal`.

Helpers may not call `propose_persona` in v1. The builder in a workshop run may also use 003's `report_goal_met` in the facilitator's closing slot, which drafts a room outcome and still does not create a persona (FR-018).

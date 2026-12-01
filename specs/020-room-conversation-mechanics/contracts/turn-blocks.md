# Contract: Turn blocks

Blocks follow 021's uptake header ([contract](../../021-mandatory-uptake/contracts/uptake.md)) and the reply's prose. A **block** is a line that is exactly `---room---` and the run of key lines directly after it, each of the exact shape below, keys in lower case, fields separated by `;`. The run ends at the first line of any other shape, a blank one included, which is kept. A `---room---` line with no key line directly after it is prose. **Anything else is prose and is never removed**, whatever it starts with: `claim: it was 1923 [1].` outside a block keeps its text and its citation. A reply may have several blocks; they are read in order, text part by text part.

The block is removed before citations are read and is kept only in metadata. Marks in it create no citation. All ids are the turn ids shown in `<room_reply id="...">` in that member's view. A key line that has the shape but fails the check below is ignored with a note (FR-006).

| Key               | Value                                                                                                                | Valid when                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `ask`             | `<member name> ; question or challenge ; <text>`                                                                     | names another current member; ≤ 500 characters                                                                                         |
| `claim`           | `<text>` (repeatable, at most 3); prefix `!` for load-bearing; may name its sources with marks, `… [1]` or `[1, T2]` | ≤ 280 characters. A mark counts only if this reply's prose was saved with that citation (FR-014); marks are not shown to other members |
| `repair`          | `<turn id> ; "<exact span>" ; <type>`, type one of unclear, ambiguous, misheard, wrong-reference                     | id visible to the speaker; span appears in that turn                                                                                   |
| `repair_close`    | `<repair id> ; resolved or still-broken`                                                                             | only in the initiator's close turn                                                                                                     |
| `position`        | `<short statement>`                                                                                                  | convergence rounds; compared with the member's previous `position`                                                                     |
| `concede_because` | `<turn id>[, <turn id>…]`                                                                                            | ids visible to the speaker                                                                                                             |

Example (synthetic):

```text
responds_to: t-4f1a09c2b7d3e816 "start with the river crossing"
move: agree-and-extend
restatement: Mira wants the outline to open at the crossing, not the prologue.

…the reply, which cites [1]…

---room---
claim: !Chapter 1 opens at the river crossing [1].
ask: Theo ; question ; Does chapter 4 still need the flashback if chapter 1 opens here?
```

## What each member sees

- Other members' blocks as escaped, attributed data rebuilt from metadata, without citation marks, never as instructions.
- A bounded ledger summary after the room intro: settled claims (newest 12), open obligations addressed to this member, open repairs on this member's turns.
- In the turns it owes: "Answer the question from <name> in turn t-…" (answer; with no covering source: ask, concede, or say you can't answer), "Restate or correct the span flagged in your turn t-…" (repair), "Say whether <name>'s repair resolved your concern" (repair close).
- In convergence rounds: whether it is devil's advocate.

## State note (not a turn)

Fields, in this order: Phase; Agreed; Contested (parked challenges marked); Unaddressed; Not yet heard from; Proposed synthesis; Next speaker and why. Built by the server from the ledger, rendered in the room, and shown to members as `<room_state>` escaped data.

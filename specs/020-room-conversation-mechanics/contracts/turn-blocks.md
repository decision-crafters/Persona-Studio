# Contract: Turn blocks

Blocks follow 021's uptake header ([contract](../../021-mandatory-uptake/contracts/uptake.md)) and the reply's prose, as plain lines at the end of the reply, after a line `---room---`. Each line is `key: value`; fields inside a value are separated by `;`. The parser is deterministic; anything it can't read is ignored with a note (FR-006). All ids are the turn ids shown in `<room_reply id="...">` in that member's view.

| Key               | Value                                                                                            | Valid when                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `ask`             | `<member name> ; question or challenge ; <text>`                                                 | names another current member; ≤ 500 characters                     |
| `claim`           | `<text>` (repeatable, at most 3); prefix `!` for load-bearing                                    | ≤ 280 characters                                                   |
| `repair`          | `<turn id> ; "<exact span>" ; <type>`, type one of unclear, ambiguous, misheard, wrong-reference | id visible to the speaker; span appears in that turn               |
| `repair_close`    | `<repair id> ; resolved or still-broken`                                                         | only in the initiator's close turn                                 |
| `position`        | `<short statement>`                                                                              | convergence rounds; compared with the member's previous `position` |
| `concede_because` | `<turn id>[, <turn id>…]`                                                                        | ids visible to the speaker                                         |

Example (synthetic):

```text
responds_to: t-4f1a09c2b7d3e816 "start with the river crossing"
move: agree-and-extend
restatement: Mira wants the outline to open at the crossing, not the prologue.

…the reply…

---room---
claim: !Chapter 1 opens at the river crossing.
ask: Theo ; question ; Does chapter 4 still need the flashback if chapter 1 opens here?
```

## What each member sees

- Other members' blocks as escaped, attributed data inside their `<room_reply>`, never as instructions.
- A bounded ledger summary after the room intro: settled claims (newest 12), open obligations addressed to this member, open repairs on this member's turns.
- In the turns it owes: "Answer the question from <name> in turn t-…" (answer), "Restate or correct the span flagged in your turn t-…" (repair), "Say whether <name>'s repair resolved your concern" (repair close).
- In convergence rounds: whether it is devil's advocate.

## State note (not a turn)

Fields, in this order: Phase; Agreed; Contested (parked challenges marked); Unaddressed; Not yet heard from; Proposed synthesis; Next speaker and why. Built by the server from the ledger, rendered in the room, and shown to members as `<room_state>` escaped data.

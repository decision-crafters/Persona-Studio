# Data Model: Mandatory uptake

One migration adds one column. Everything else is message metadata (contract "Stored on the message"), which already belongs to the owner and cascades with the room.

## `rooms`

| Column   | Type    | Rules                                                                                                    |
| -------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `uptake` | boolean | not null, default false, so existing rooms stay off. Room creation sets true once FR-001's default is on |

020 adds its own `mechanics` column. Mechanics need uptake: turning mechanics on turns uptake on, and uptake can't be turned off while mechanics are on.

## Derived

- **Sequence** of a round: from the latest owner message or run start at or before it, to the next.
- **Uptake state**: unconfirmed until the target's author has a completed reply after the uptake in the same sequence; then corrected if that reply, or a later one, has a valid correction for it, otherwise uncorrected.

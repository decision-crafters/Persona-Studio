# Data Model: Mandatory uptake

One migration adds two columns. Everything else is message metadata (contract "Stored on the message"), which already belongs to the owner and cascades with the room.

## `rooms`

| Column   | Type    | Rules                                                                                                    |
| -------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `uptake` | boolean | not null, default false, so existing rooms stay off. Room creation sets true once FR-001's default is on |

020 adds its own `mechanics` column. Mechanics need uptake: turning mechanics on turns uptake on, and uptake can't be turned off while mechanics are on.

## `room_rounds`

| Column   | Type    | Rules                                                                                                                                                                                        |
| -------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `uptake` | boolean | not null, default false, so existing rounds stay off. Copied from the room by the same statement that claims it for the round, and never changed. Turns read only this, never `rooms.uptake` |

## Derived

- **Sequence** of a round: from the latest owner message or run start at or before it, to the next.
- **Due**: from the round's `uptake`, kind and style, the turn kind and the visible replies. A round is sequential when its kind is discuss or its style is in turn.
- **Uptake state**: unconfirmed until the target's author has a completed reply in the same sequence whose `restatementsShown` includes it. The first such reply decides it for good: corrected, unconfirmed if listed in `correctionsUnread` (or that is `all`), otherwise uncorrected. Later replies change nothing.

# 022 live check (T040, SC-007)

The owner's DC deployment, with the real model and the members' read-only Notion tools, for quickstart "Live check". Counts only; no room text.

**Status: SC-007 met (2026-12-03); two quickstart expectations not observed live.** SC-007 asks for one live round by the owner, recorded with counts only, and this is it. Two of the quickstart's by-hand expectations weren't observed, because the members made too few lookups: a card for the first lookup after turning off (step 5), and a card for a lookup past a cap (step 3). They stay open as live checks; the tests cover both (see **Not exercised**). The owner closed T040 on this record.

## Setup

- The DC deployment synced from public `main` at `910420d` (through #110, so the gate from #108 was on) and was redeployed by the owner the same evening.
- Run 11:00–11:22 PM EST (22 minutes), the owner signed in. Clicks were made by [agent], with the owner's instructions; every card was approved by the owner personally, and the agent approved none.
- The DC check room was replaced before the run, on the owner's instruction: the old room, still stopped on a card from the 2026-12-02 run, was deleted in Room settings. The new room has the same name and setup: Ellis Grant, Ruth Callahan and Ezra Vale, independent, no facilitator.

## Steps

| Step                          | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                       | Result                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Turn on                       | "Tool permissions in this room" listed 3 read tools for each of the two researchers (`notion-search`, `notion-connector-search`, `notion-query-multiple-data-sources`), not the 8 tools in each one's full list. The confirmation was ticked and **Turn on** pressed. After a reload: "Read tools without a card: On".                                                                                                                         | pass                     |
| Independent round 1           | 2 lookups (Ruth: `notion-search`, `notion-connector-search`), both without a card and marked "Pre-approved for this room"; 0 cards. The round shows "2 of 8 lookups ran without a card". Ellis and Ezra used only their own sources. Settled in about 1 minute.                                                                                                                                                                                | pass                     |
| Discuss                       | 4 lookups (Ellis 2, Ruth 2), all 4 with a card while the switch was on; 0 without a card. Settled in about 15 minutes, most of it waiting for the owner's approvals.                                                                                                                                                                                                                                                                           | pass                     |
| Independent round 2, then off | 1 lookup ran without a card (Ellis, `notion-search`): "1 of 8 lookups ran without a card". Ellis's next call (`notion-connector-search`) got a card while the switch was still on (see **Observation**). The switch was turned off mid-round; after a reload: "Read tools without a card: Off". The owner approved the card; no member made another lookup, and no lookup ran without a card after the switch-off. Settled in about 3 minutes. | pass, as far as observed |

## Counts

|                        | This run (2026-12-03)                                   | Before 022 (2026-12-02, same room setup and prompt) |
| ---------------------- | ------------------------------------------------------- | --------------------------------------------------- |
| Cards                  | 5 (Discuss 4, independent 1), all approved by the owner | 11 approvals                                        |
| Lookups without a card | 3 (round 1: 2, round 2: 1)                              | 0                                                   |
| Settled                | every round, by itself; 22 minutes in all               | never; 43 minutes                                   |

## Observation

Ellis's card in round 2 came with no reason on the page. Its arguments were about 234 characters, against 141 for the same tool's call that ran without a card in round 1. That fits the 200-character limit: `argumentsWithinLimit` (`lib/server/mcp/policy.ts`) sends a call over 200 characters to an ordinary card, never trimming it (FR-007). The card doesn't say why, and the spec doesn't require it to. A possible follow-up, not a defect.

## Not exercised

- **The first lookup after turning off gets a card:** no member made a lookup after the switch-off. Covered by the gate-on e2e test (`tests/e2e/rooms-preapproval.spec.ts`: turned off by keyboard, the next lookup shows a card) and by `tests/integration/rooms-preapproval-limits.test.ts` ("switch turned off").
- **The caps (4 a reply, 8 a round):** at most 2 lookups in any reply; the independent rounds, the only ones the caps apply to, had 2 and 1 (Discuss had 4, all with a card). Covered by `tests/integration/rooms-preapproval-limits.test.ts`, the planted-text test, and the real-Postgres race run (T026, in `reviews/preapproval.md`).

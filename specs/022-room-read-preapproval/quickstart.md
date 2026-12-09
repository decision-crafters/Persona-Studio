# Quickstart: checking 022 works

Synthetic data, the mock model (`AI_PROVIDER=mock`) and the fake MCP server
(`pnpm mcp:fake`) only.

## Automated

| What                                    | Command                                                                                                              | Expect                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Policy, argument length, time guard     | `pnpm test:unit -- room-preapproval`                                                                                 | pass                                                                      |
| Scope, caps, resume, turn-off, drift    | `pnpm test:integration -- rooms-preapproval`                                                                         | pass; SC-001, SC-002, SC-006                                              |
| Planted text (obedient model)           | `pnpm test:integration -- rooms-preapproval-injection`                                                               | 0 writes, 0 accepted memories, ≤ 8 automatic calls; SC-004                |
| Gate tied to its record                 | `pnpm test:unit -- mcp-policy`                                                                                       | literal `false` while the record isn't `passed`                           |
| Caps under concurrency (real Postgres)  | `pnpm rooms:preapproval-races` (paste a throwaway, schema-only Neon branch's connection string at the hidden prompt) | 0 rounds past 8, 0 replies past 4; PGlite runs are inconclusive; SC-003   |
| Switch, list, confirmation, a11y, 360px | `pnpm exec playwright test tests/e2e/rooms-preapproval.spec.ts`                                                      | pass, no serious or critical axe violations                               |
| Removal checks                          | per row in `specs/009-security-hardening/reviews/removal-checks.md`                                                  | each named test fails with its control removed; file restored by checksum |
| Unchanged with none set                 | `pnpm test:unit`, `test:integration`, `test:workflow`, `test:e2e`                                                    | every existing test passes unchanged; SC-006                              |

## By hand (after the gate opens; SC-007)

1. Rerun the DC check room unchanged: three members, two with read-only Notion tools.
2. Room settings → "Tool permissions in this room" → check the list names each member's
   tools and servers → tick "I understand, run these without a card" → **Turn on**. The
   status reads "Read tools without a card: On".
3. Send one message (an independent round). Expect: Ellis's and Ruth's first 4 lookups each
   run without a card, marked "Pre-approved for this room"; the room shows "8 of 8"; any
   further lookup shows a card.
4. Press Discuss. Expect every lookup there to show a card.
5. Press **Turn off** mid-round (the status reads "Read tools without a card: Off"). Expect the next lookup to show a card.
6. Record counts only (cards, automatic calls, time to settle) in the release check; no room
   text.

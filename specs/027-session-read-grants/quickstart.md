# Quickstart: checking 027 works

Synthetic data, the mock model (`AI_PROVIDER=mock`) and the fake MCP server
(`pnpm mcp:fake`) only.

## Automated

| What                                                 | Command                                                                                                           | Expect                                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Rules: idle end, allowance steps, offer, passage     | `pnpm test:unit -- session-grant`                                                                                 | pass                                                                        |
| Chat: grant, scope, escalation, stop, end, drift     | `pnpm test:integration -- session-grants`                                                                         | pass; SC-001, SC-002, SC-003                                                |
| Rooms: per member, every round kind, runs, 022 first | `pnpm test:integration -- session-grants-rooms`                                                                   | pass; another member gets a card; a run is its own session                  |
| Planted text (obedient model)                        | `pnpm test:integration -- session-grants-injection`                                                               | 0 writes, 0 accepted memories, 0 new grants, no copied passage sent; SC-005 |
| Gate tied to its record                              | `pnpm test:unit -- mcp-policy`                                                                                    | literal `false` while the record isn't `passed`                             |
| Allowance under concurrency (real Postgres)          | `pnpm session-grants:races` (paste a throwaway, schema-only Neon branch's connection string at the hidden prompt) | 0 grants past their allowance; PGlite runs are inconclusive; SC-004         |
| Card choice, list, Stop allowing, End session, a11y  | `pnpm exec playwright test tests/e2e/session-grants.spec.ts`                                                      | pass, no serious or critical axe violations at 360 px                       |
| Removal checks                                       | per row in `specs/009-security-hardening/reviews/removal-checks.md`                                               | each named test fails with its control removed; file restored by checksum   |
| Unchanged with no grants                             | `pnpm test:unit`, `test:integration`, `test:workflow`, `test:e2e`                                                 | every existing test passes unchanged; SC-007                                |

## By hand (after the gate opens; SC-008)

1. Note Settings → Tool approvals: cards, repeat reads, calls without a card.
2. In a direct chat with a persona holding a read tool, ask for something that needs several
   lookups. On the first card choose **Approve, and allow for the rest of this session (up
   to 25 calls)**. Expect later lookups to run without a card, marked "Allowed for this
   session", and "Allowed in this session" to show the count.
3. Press **Stop allowing**. Expect the next lookup to show a card.
4. In a room with two members holding the same read tool, grant one member. Expect the other
   member's lookups still to show cards, in an independent round and in Discuss.
5. Start a room run. Expect the first lookup in the run to show a card (a new session).
6. Leave a chat idle for 30 minutes, come back. Expect "Allowed in this session" to say the
   session ended, and the next lookup to show a card.
7. Compare Settings → Tool approvals after a week of use. Record counts only in the release
   check; no conversation text.

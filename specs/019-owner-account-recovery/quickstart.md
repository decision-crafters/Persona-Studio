# Quickstart: validating account recovery

Use synthetic accounts and passwords. Details: [contracts/recovery.md](./contracts/recovery.md), [data-model.md](./data-model.md).

## Automated

```bash
npx -y pnpm@12.3.4 test:unit
npx -y pnpm@12.3.4 test:integration
E2E_PORT=3210 npx -y pnpm@12.3.4 test:e2e
npx -y pnpm@12.3.4 threat-model:status
```

## Scenarios

| #   | Do                                                                                                         | Expect                                                                                                          | Covers                     |
| --- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| V1  | No `RESEND_API_KEY`: open sign-in, post to both routes                                                     | Guide link, no form, 404s; everything else works                                                                | FR-001, FR-014, SC-005     |
| V2  | Fake sender: request with the owner's and another address                                                  | Identical responses, one message, response doesn't wait for a sender that hangs                                 | FR-002, FR-003, SC-003     |
| V3  | Complete a reset with two sessions open                                                                    | New password works, old refused, both sessions ended, no cookie set                                             | FR-008                     |
| V4  | Submit expired, used, superseded, wrong links, and one issued before a password change                     | All `invalid_link`, nothing changed                                                                             | FR-004, SC-002             |
| V5  | Two submissions of one link at once; 20 requests at once. Repeat by hand on a Neon branch                  | One success; at most 3 messages                                                                                 | FR-004, FR-009, SC-002/004 |
| V6  | Open the link several times, try a short password, then a good one; watch requests and `Referer`           | The token appears only in the POST body; the good one works                                                     | FR-005, FR-007             |
| V7  | Forged `Host`; a provider that redirects; a preview; gate off; a site address on http, including localhost | Link unchanged; key not forwarded; nothing sent in the last three                                               | FR-006, FR-013, FR-017     |
| V8  | **Live**, owner's own Resend account: test message, then a full reset                                      | Both arrive; signed in within 5 minutes; record sender, status and time                                         | FR-015, FR-016, SC-001     |
| V9  | Change the password with two browsers; wrong current password                                              | Caller stays signed in, the other doesn't; wrong one changes nothing                                            | FR-018, FR-019             |
| V10 | Run the command in a terminal on a test database, then each refusal                                        | Password changed, sessions ended, no other rows changed, no secret printed                                      | FR-020                     |
| V11 | Import-boundary test; keyboard-only and axe on the new pages at 360 px and desktop                         | Pass                                                                                                            | FR-012, FR-022             |
| V12 | Remove each AC1–AC10 control, run its test, restore by checksum                                            | Each test fails when removed; logged in 009's removal checks                                                    | FR-023, SC-006             |
| V13 | Fake sender: reset, then change in Settings; repeat with a sender that fails                               | A password-changed notice with no link each time; a failed notice doesn't undo the change                       | FR-010                     |
| V14 | Compare all three messages with the contract; plant persona and conversation text first                    | Exact fixed text; none of the planted text                                                                      | FR-011                     |
| V15 | Follow the recovery guide from a fresh checkout                                                            | Covers Resend setup, shared-sender limits, click tracking, the command, and the warning not to delete the owner | FR-021                     |

V8 needs the owner: the provider account and key, and their approval. Agents never see the key.

# Data Model: Owner account recovery

Migration `0024_owner_account_recovery.sql` adds two tables and changes none. Neither is exported, and neither holds reversible secrets, so `SECRET_COLUMNS` doesn't change.

## `password_reset`

At most one row.

| Column                 | Type        | Rules                                             |
| ---------------------- | ----------- | ------------------------------------------------- |
| `id`                   | text        | primary key; check `= 'singleton'`                |
| `owner_id`             | text        | references `user.id`, cascade on delete; not null |
| `token_hash`           | text        | SHA-256 hex of the token; unique; not null        |
| `password_fingerprint` | text        | SHA-256 hex of `account.password` at issue        |
| `expires_at`           | timestamptz | issue time + 30 minutes                           |
| `created_at`           | timestamptz | not null                                          |

```text
none ──issue──▶ usable ──issue──▶ usable (old link dead)
                  ├──acceptable submit──▶ none (password changed, all sessions ended)
                  ├──expiry────────────▶ unusable
                  └──password changed──▶ unusable (fingerprint differs)
```

Consuming, in one transaction:

1. Delete the row where `token_hash` matches and `expires_at > now()`, returning it. No row: refuse.
2. Confirm `owner_id` is still the deployment's owner, and lock their credential account.
3. Compare the fingerprint. Different: refuse.
4. Update the password and delete all the owner's sessions.

A refusal or error rolls everything back.

## `account_events`

The send allowance and attempt counts. No message content or addresses.

| Column       | Type        | Rules                                                                                  |
| ------------ | ----------- | -------------------------------------------------------------------------------------- |
| `id`         | uuid        | primary key                                                                            |
| `kind`       | text        | check: `reset_request`, `reset_failure`, `reset_email`, `test_email`, `change_attempt` |
| `client_key` | text        | HMAC of the client address; null for `reset_email`, `test_email` and `change_attempt`  |
| `created_at` | timestamptz | not null                                                                               |

Index on `(kind, created_at)`. Limits are in [research.md](./research.md) R5. A message slot is taken before sending and isn't returned if sending fails, so failures can't be used to exceed the limit.

The database also checks that `token_hash` is 64 hex characters and that `client_key` is a hash or `untrusted`, so neither a token nor an address can be stored by mistake.

## Existing tables used

- `account`: `password` of the owner's `credential` row, written only by `password.ts` after setup.
- `session`: rows deleted on change or reset.
- `deployment`, `user`: read for the owner and the recipient.

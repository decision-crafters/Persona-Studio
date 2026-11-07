# Contract: encryption-key rotation (FR-015, SC-007)

## Command

```bash
APP_ENCRYPTION_KEY=<new> APP_ENCRYPTION_KEY_PREVIOUS=<old> pnpm secrets:rotate [--dry-run]
```

Runs on the server with the deployment's database environment. Never prints key values or
secrets.

As built: the npm script runs `tsx --conditions=react-server` (the database client is
server-only). It checks the keys before opening the database and closes the database when it
finishes.

## Behavior

1. Refuses to start unless both keys are set, valid (32 bytes, base64) and different.
2. For each stored secret, in its own transaction:
   - already version 2 with the current key id → skip;
   - otherwise decrypt (version 1 or version 2 with either key) and re-encrypt as version 2
     with the current key.
3. A row that decrypts with neither key is reported by id and left unchanged. The command exits
   non-zero.
4. Ends by re-reading every row and confirming none still uses the previous key id or version 1.

`--dry-run` reports what would change and changes nothing.

## Output

```text
secrets:rotate  checked=12 rotated=9 skipped=3 failed=0  remaining_on_previous=0
done: you can now remove APP_ENCRYPTION_KEY_PREVIOUS
```

Exit codes: `0` all rows on the current key · `1` some rows failed or remain · `2` bad
configuration.

## Guarantees

- **Resumable**: stopping at any point leaves every row readable with one of the two keys, and a
  rerun finishes the job (US5 AS3).
- **Idempotent**: a second run rotates nothing.
- The app keeps working during rotation, because decrypt accepts both keys.

## Owner procedure (documented in the security guide)

1. Generate a new key.
2. Set `APP_ENCRYPTION_KEY_PREVIOUS` to the old value and `APP_ENCRYPTION_KEY` to the new one,
   then redeploy.
3. Run `pnpm secrets:rotate`.
4. Remove `APP_ENCRYPTION_KEY_PREVIOUS` and redeploy.

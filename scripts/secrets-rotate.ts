/**
 * pnpm secrets:rotate [--dry-run]  (009 FR-015, contracts/key-rotation.md)
 *
 * Re-encrypts every stored secret with APP_ENCRYPTION_KEY, reading old values with
 * APP_ENCRYPTION_KEY_PREVIOUS. Never prints key values or secrets.
 * Exit codes: 0 all rows on the current key · 1 some rows failed or remain · 2 bad configuration.
 */
import { closeDb, getDb } from "../lib/server/db/client";
import { checkRotationKeys, rotateSecrets } from "../lib/server/secrets-rotate";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  // Check the keys before touching the database, so a bad configuration opens nothing.
  try {
    checkRotationKeys();
  } catch (e) {
    process.stderr.write(`secrets:rotate  ${(e as Error).message}\n`);
    process.exitCode = 2;
    return;
  }
  let result;
  try {
    result = await rotateSecrets(await getDb(), { dryRun });
  } finally {
    await closeDb();
  }
  const {
    checked,
    rotated,
    wouldRotate,
    skipped,
    failed,
    remainingOnPrevious,
  } = result;
  process.stdout.write(
    dryRun
      ? `secrets:rotate (dry run)  checked=${checked} would_rotate=${wouldRotate} skipped=${skipped} failed=${failed}\n`
      : `secrets:rotate  checked=${checked} rotated=${rotated} skipped=${skipped} failed=${failed}  remaining_on_previous=${remainingOnPrevious}\n`,
  );
  if (failed)
    process.stdout.write(`failed rows: ${result.failedIds.join(", ")}\n`);
  if (failed || remainingOnPrevious) process.exitCode = 1;
  else if (!dryRun)
    process.stdout.write(
      "done: you can now remove APP_ENCRYPTION_KEY_PREVIOUS\n",
    );
}

void main();

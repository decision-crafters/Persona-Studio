import { passwordRuleError } from "@/lib/password-rules";
import type { Db } from "../db/client";
import {
  getOwnerCredential,
  hashNewPassword,
  PasswordConflictError,
  setOwnerPassword,
} from "./password";

/**
 * The conversation behind `pnpm owner:reset-password` (019 US4, FR-020, research R9): a way
 * back in for someone with database access. It prompts for everything, so it can't act on
 * whichever database a local environment points at, and it prints no secret and no raw
 * database error (those can carry the connection string).
 *
 * Returns the exit code: 0 changed, 1 not changed or not confirmed.
 */
export type OwnerResetIo = {
  ask: (text: string, opts: { hidden: boolean }) => Promise<string>;
  print: (line: string) => void;
  open: (url: string) => Promise<{ db: Db; close: () => Promise<void> }>;
};

/** A reason to stop that is safe to show. */
class Stop extends Error {}

const UNCHANGED = "Nothing was changed.";

function parseConnection(raw: string): { url: string; label: string } {
  const value = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Stop("That isn't a connection string.");
  }
  if (!["postgres:", "postgresql:"].includes(parsed.protocol))
    throw new Stop("A connection string starts with postgresql://.");
  return { url: value, label: `${parsed.hostname}${parsed.pathname}` };
}

export async function runOwnerReset(io: OwnerResetIo): Promise<0 | 1> {
  let close = async () => {};
  try {
    const { url, label } = parseConnection(
      await io.ask("Database connection string (hidden): ", { hidden: true }),
    );
    io.print(`Database: ${label}`);

    let db: Db;
    let cred;
    try {
      ({ db, close } = await io.open(url));
      cred = await getOwnerCredential(db);
    } catch {
      throw new Stop(
        "Couldn't read that database. Check the connection string and your network.",
      );
    }
    if (!cred)
      throw new Stop("This database has no owner with a password yet.");

    io.print(`Owner: ${cred.email}`);
    const typed = await io.ask("Type the owner's email to confirm: ", {
      hidden: false,
    });
    if (typed.trim().toLowerCase() !== cred.email.toLowerCase())
      throw new Stop("That doesn't match the owner's email.");

    const password = await io.ask("New password (hidden): ", { hidden: true });
    const problem = passwordRuleError(password);
    if (problem) throw new Stop(problem);
    if ((await io.ask("Again (hidden): ", { hidden: true })) !== password)
      throw new Stop("The passwords don't match.");

    const newHash = await hashNewPassword(password);
    try {
      await setOwnerPassword(db, { cred, newHash });
    } catch (e) {
      if (e instanceof PasswordConflictError)
        throw new Stop(
          "The owner's password changed while this was running. Run it again.",
        );
      // The connection may have failed after the change was saved.
      io.print(
        "Couldn't confirm the change. Try signing in with the new password before running this again.",
      );
      return 1;
    }
    io.print("Password changed, and every session signed out.");
    return 0;
  } catch (e) {
    io.print(`${e instanceof Stop ? e.message : "Stopped."} ${UNCHANGED}`);
    return 1;
  } finally {
    await close().catch(() => {});
  }
}

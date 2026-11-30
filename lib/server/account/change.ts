import "server-only";
import { z } from "zod";
import { passwordRuleError } from "@/lib/password-rules";
import { fail, ok, type ActionResult } from "../actions/result";
import type { Db } from "../db/client";
import { takeAccountEvent } from "./limits";
import {
  getOwnerCredential,
  hashNewPassword,
  PasswordConflictError,
  setOwnerPassword,
  verifyOwnerPassword,
} from "./password";

/**
 * Change the password while signed in (019 US3, FR-018). Ends every session but the
 * caller's. `sessionId` comes from the request's session, never from input, so a caller
 * can't choose which session survives.
 */
const input = z.strictObject({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().max(1024),
});

export async function changeOwnerPassword(
  db: Db,
  ownerId: string,
  sessionId: string,
  raw: unknown,
): Promise<ActionResult<{ changed: true }>> {
  const parsed = input.safeParse(raw);
  if (!parsed.success)
    return fail("invalid_input", "Enter your current and new passwords.");
  const { currentPassword, newPassword } = parsed.data;
  const problem = passwordRuleError(newPassword);
  if (problem) return fail("invalid_input", problem, { field: "newPassword" });

  const cred = await getOwnerCredential(db);
  if (!cred || cred.ownerId !== ownerId)
    return fail("not_found", "This account has no password to change.");

  // Counted before the check, so guessing is limited even from a stolen session.
  const slot = await takeAccountEvent(db, { kind: "change_attempt" });
  if (!slot.ok)
    return fail(
      "rate_limited",
      `Too many attempts. Try again in ${Math.ceil(slot.retryAfterSeconds / 60)} min.`,
    );
  if (!(await verifyOwnerPassword(cred, currentPassword)))
    return fail("invalid_input", "That isn’t your current password.", {
      field: "currentPassword",
    });

  try {
    await setOwnerPassword(db, {
      cred,
      newHash: await hashNewPassword(newPassword),
      keepSessionId: sessionId,
    });
  } catch (e) {
    if (e instanceof PasswordConflictError)
      return fail(
        "conflict",
        "Your password was changed somewhere else in the meantime. Try again.",
      );
    throw e;
  }
  return ok({ changed: true });
}

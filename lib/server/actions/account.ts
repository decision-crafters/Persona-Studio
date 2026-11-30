"use server";
import { after } from "next/server";
import { changeOwnerPassword } from "../account/change";
import { accountEmailStatus } from "../account/config";
import { sendPasswordChanged, sendTest } from "../account/email";
import { takeAccountEvent } from "../account/limits";
import { getDb } from "../db/client";
import { logError } from "../log";
import { getOwnerSession, withOwner } from "../require-owner";
import { fail, ok } from "./result";

/** Account Server Actions (019). Owner only. Report whether email is set up, never values. */
export async function getAccountEmailStatus() {
  return withOwner(async () => ok(accountEmailStatus()));
}

/** Changes the password and ends every other session. The notice goes after the answer. */
export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}) {
  return withOwner(async (o) => {
    const current = await getOwnerSession();
    if (!current || current.owner.ownerId !== o.ownerId)
      return fail("unauthorized", "Sign in as the owner to continue");
    const db = await getDb();
    const result = await changeOwnerPassword(
      db,
      o.ownerId,
      current.sessionId,
      input,
    );
    if (result.ok)
      after(async () => {
        try {
          await sendPasswordChanged(db);
        } catch (e) {
          // The name only: a message can hold the values a query was given.
          logError("account.notice", new Error((e as Error)?.name ?? "error"));
        }
      });
    return result;
  });
}

/** Sends the owner a test message. Takes no input: the recipient and text are fixed. */
export async function sendTestEmail() {
  return withOwner(async () => {
    if (!accountEmailStatus().setUp)
      return fail("provider_not_configured", NOT_SET_UP);
    const db = await getDb();
    const slot = await takeAccountEvent(db, { kind: "test_email" });
    if (!slot.ok)
      return fail(
        "rate_limited",
        `You can send 3 test messages an hour. Try again in ${Math.ceil(slot.retryAfterSeconds / 60)} min.`,
      );
    switch (await sendTest(db)) {
      case "sent":
        return ok({ accepted: true });
      case "not_set_up":
        return fail("provider_not_configured", NOT_SET_UP);
      case "sender_refused":
        return fail(
          "provider_unavailable",
          "Resend refused the message. Check the API key and the sender. The shared sender delivers only to your Resend account's own address.",
        );
      case "provider_limit":
        return fail(
          "provider_unavailable",
          "Resend's sending limit was reached. Try again later.",
        );
      case "unavailable":
        return fail(
          "provider_unavailable",
          "Resend couldn't be reached. Try again in a few minutes.",
        );
    }
  });
}

const NOT_SET_UP = "Email isn't available for this studio.";

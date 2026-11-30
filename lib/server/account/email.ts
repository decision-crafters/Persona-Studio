import "server-only";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import { logWarn } from "../log";
import { guardedFetch, type Resolver } from "../ssrf";
import { accountEmail, type AccountEmail } from "./config";
import { getOwnerCredential } from "./password";

/**
 * The only email the studio sends: three fixed messages, each to the stored owner address
 * (019 FR-002, FR-011–FR-013; contracts/recovery.md "Messages"). There is no general send
 * function, and only the files listed in account-boundary.test.ts may import this one, so
 * nothing a model or tool does can reach it (threat row AC7).
 *
 * Plain text only. One attempt: the owner can ask again. The provider's words are never
 * read, returned or logged, because they can repeat the key, the address or the link.
 */
const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

export type SendResult =
  "sent" | "not_set_up" | "sender_refused" | "provider_limit" | "unavailable";

/** Test seams. Production callers pass none. */
export type SendDeps = {
  env?: Record<string, string | undefined>;
  reviewed?: boolean;
  fetchImpl?: typeof fetch;
  resolve?: Resolver;
  timeoutMs?: number;
};

type Message = { subject: string; text: string };

const lines = (...parts: string[]) => parts.join("\n\n") + "\n";

/** Base64url, as issued by reset.ts; anything else could change the link. */
const TOKEN = /^[A-Za-z0-9_-]{32,64}$/;

/** "Reset your password", with a link that works once. */
export async function sendResetLink(
  db: Db,
  token: string,
  deps: SendDeps = {},
): Promise<SendResult> {
  if (!TOKEN.test(token)) throw new Error("Not a reset token.");
  return deliver(db, deps, "reset_link", ({ siteOrigin }) => ({
    subject: "Reset your Persona Studio password",
    text: lines(
      "Someone asked to reset the password of your Persona Studio.",
      // The token is in the fragment, which browsers never send to a server.
      `To choose a new password, open this link:\n${siteOrigin}/sign-in/reset#token=${token}`,
      "It works once, for 30 minutes. A newer link replaces it.",
      "If you didn't ask for this, ignore this message. Your password hasn't changed.",
    ),
  }));
}

/** "Your password changed". No link, so it can't be mistaken for a reset. */
export function sendPasswordChanged(
  db: Db,
  deps: SendDeps = {},
): Promise<SendResult> {
  const when = `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;
  return deliver(db, deps, "password_changed", () => ({
    subject: "Your Persona Studio password changed",
    text: lines(
      `The password of your Persona Studio was changed on ${when}.`,
      "If this was you, there's nothing to do.",
      "If it wasn't, someone else may have access. Reset the password from the sign-in page, or with the command in the recovery guide (docs/account-recovery.md), and check who can read this inbox.",
    ),
  }));
}

/** The owner's test message. */
export function sendTest(db: Db, deps: SendDeps = {}): Promise<SendResult> {
  return deliver(db, deps, "test", () => ({
    subject: "Persona Studio test message",
    text: lines(
      "Email is working for your Persona Studio.",
      "You asked for this message in Settings.",
    ),
  }));
}

async function deliver(
  db: Db,
  deps: SendDeps,
  kind: string,
  compose: (config: AccountEmail) => Message,
): Promise<SendResult> {
  const config = accountEmail(deps.env ?? process.env, deps.reviewed);
  if (!config) return "not_set_up";
  const owner = await getOwnerCredential(db);
  if (!owner) return "not_set_up";
  const { subject, text } = compose(config);
  let status: number;
  try {
    const { response } = await guardedFetch(ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
        "user-agent": "persona-studio",
        "idempotency-key": randomUUID(),
      },
      body: JSON.stringify({
        from: config.from,
        to: owner.email,
        subject,
        text,
      }),
      signal: AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS),
      // A redirect would carry the key to another host (research R6).
      maxRedirects: 0,
      resolve: deps.resolve,
      fetchImpl: deps.fetchImpl,
    });
    status = response.status;
    void response.body?.cancel().catch(() => {});
  } catch {
    logWarn("account.email", "the email provider couldn't be reached", {
      kind,
    });
    return "unavailable";
  }
  if (status >= 200 && status < 300) return "sent";
  logWarn("account.email", "the email provider refused a message", {
    kind,
    status,
  });
  if (status === 429) return "provider_limit";
  return status >= 400 && status < 500 ? "sender_refused" : "unavailable";
}

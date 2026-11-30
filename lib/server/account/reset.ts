import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { passwordRuleError } from "@/lib/password-rules";
import { getDb, type Db } from "../db/client";
import { passwordReset } from "../db/schema";
import { logError } from "../log";
import { crossSiteRefusal } from "../request-origin";
import { accountClientKey } from "./client-key";
import { accountEmail } from "./config";
import { sendPasswordChanged, sendResetLink, type SendDeps } from "./email";
import { takeAccountEvent } from "./limits";
import {
  getOwnerCredential,
  hashNewPassword,
  PasswordConflictError,
  setOwnerPassword,
  type OwnerCredential,
} from "./password";

/**
 * Password reset by email (019 US1; contracts/recovery.md, data-model "Consuming"). Both
 * routes are public: nothing here trusts the caller, and nothing about the owner can be
 * learned from an answer.
 */
const LIFETIME_MS = 30 * 60_000;

/** Test seams. The routes pass none. */
export type ResetDeps = {
  db?: () => Promise<Db>;
  env?: Record<string, string | undefined>;
  reviewed?: boolean;
  now?: () => Date;
  after?: (work: () => Promise<void>) => void | Promise<void>;
  send?: Pick<SendDeps, "fetchImpl" | "resolve" | "timeoutMs">;
};

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

const answer = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const refuse = (status: number, code: string, message: string) =>
  answer(status, { error: { code, message } });

const invalid = () => refuse(400, "invalid", "That request isn't valid.");
const unavailable = () =>
  refuse(404, "not_found", "Password reset by email isn't available.");
const limited = () =>
  refuse(429, "rate_limited", "Too many attempts. Try again in an hour.");
/** The same for every cause, so it can't be used to learn about a link. */
const invalidLink = () =>
  refuse(400, "invalid_link", "This link has expired or was already used.");

/** Reads at most `limit` bytes of JSON; undefined when there is more or it isn't JSON. */
async function readJson(request: Request, limit: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      return undefined;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return undefined;
  }
}

async function runAfter(deps: ResetDeps, work: () => Promise<void>) {
  const safe = async () => {
    try {
      await work();
    } catch (e) {
      // The name only: a database error's message can hold the values it was given.
      logError("account.reset", new Error((e as Error)?.name ?? "error"));
    }
  };
  if (deps.after) return deps.after(safe);
  const { after } = await import("next/server");
  after(safe);
}

const available = (deps: ResetDeps) =>
  !!accountEmail(deps.env ?? process.env, deps.reviewed);

const requestBody = z.strictObject({
  email: z
    .string()
    .max(254)
    .transform((e) => e.trim().toLowerCase())
    .refine((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
});

/**
 * POST /api/account/reset-request. Answers before looking anything up: everything that
 * depends on the address happens afterwards (FR-003, threat row AC1).
 */
export async function handleResetRequest(
  request: Request,
  deps: ResetDeps = {},
): Promise<Response> {
  const refused = crossSiteRefusal(request);
  if (refused) return refused;
  if (!available(deps)) return unavailable();
  const body = requestBody.safeParse(await readJson(request, 1024));
  if (!body.success) return invalid();

  const db = await (deps.db ?? getDb)();
  const clientKey = accountClientKey(request.headers, deps.env ?? process.env);
  const slot = await takeAccountEvent(
    db,
    { kind: "reset_request", clientKey },
    deps.now?.(),
  );
  if (!slot.ok && slot.scope === "client") return limited();
  if (slot.ok)
    await runAfter(deps, () => issueResetLink(db, body.data.email, deps));
  return answer(202, { ok: true });
}

/** Sends the owner a new link, replacing any other, when `email` is theirs. */
async function issueResetLink(db: Db, email: string, deps: ResetDeps) {
  const owner = await getOwnerCredential(db);
  if (!owner || owner.email.trim().toLowerCase() !== email) return;
  const now = deps.now?.() ?? new Date();
  // Before replacing the link, so a flood can't keep invalidating the one just sent.
  const slot = await takeAccountEvent(db, { kind: "reset_email" }, now);
  if (!slot.ok) return;
  const token = randomBytes(32).toString("base64url");
  const row = {
    ownerId: owner.ownerId,
    tokenHash: sha256(token),
    passwordFingerprint: sha256(owner.passwordHash),
    expiresAt: new Date(now.getTime() + LIFETIME_MS),
    createdAt: now,
  };
  await db
    .insert(passwordReset)
    .values(row)
    .onConflictDoUpdate({ target: passwordReset.id, set: row });
  await sendResetLink(db, token, sendDeps(deps));
}

const sendDeps = (deps: ResetDeps): SendDeps => ({
  ...deps.send,
  env: deps.env,
  reviewed: deps.reviewed,
});

const resetBody = z.strictObject({ token: z.string(), password: z.string() });

/** POST /api/account/reset. */
export async function handleReset(
  request: Request,
  deps: ResetDeps = {},
): Promise<Response> {
  const refused = crossSiteRefusal(request);
  if (refused) return refused;
  if (!available(deps)) return unavailable();
  const body = resetBody.safeParse(await readJson(request, 2048));
  if (!body.success) return invalid();
  const { token, password } = body.data;

  const db = await (deps.db ?? getDb)();
  const now = deps.now?.() ?? new Date();
  try {
    const cred = await usableBy(db, token, now);
    if (!cred) {
      // Only failures count, so nobody can use up the limit to block a working link.
      const slot = await takeAccountEvent(
        db,
        {
          kind: "reset_failure",
          clientKey: accountClientKey(request.headers, deps.env ?? process.env),
        },
        now,
      );
      return slot.ok ? invalidLink() : limited();
    }
    const problem = passwordRuleError(password);
    if (problem) return refuse(400, "invalid_password", problem);

    await setOwnerPassword(db, {
      cred,
      newHash: await hashNewPassword(password),
      within: async (tx) => {
        const used = await tx
          .delete(passwordReset)
          .where(
            and(
              eq(passwordReset.tokenHash, sha256(token)),
              gt(passwordReset.expiresAt, now),
            ),
          )
          .returning({ id: passwordReset.id });
        if (!used.length) throw new LinkUsedError();
      },
    });
  } catch (e) {
    if (e instanceof LinkUsedError || e instanceof PasswordConflictError)
      return invalidLink();
    logError("account.reset", new Error((e as Error)?.name ?? "error"));
    return refuse(500, "internal", "Something went wrong. Try again.");
  }
  await runAfter(deps, async () => {
    await sendPasswordChanged(db, sendDeps(deps));
  });
  return answer(200, { ok: true });
}

class LinkUsedError extends Error {}

/**
 * The owner's credential if `token` is the current link: not expired, for today's owner,
 * and issued for the password they still have. `setOwnerPassword` re-checks the password
 * under a lock, and the link is used up in the same transaction.
 */
async function usableBy(
  db: Db,
  token: string,
  now: Date,
): Promise<OwnerCredential | null> {
  const [row] = await db
    .select()
    .from(passwordReset)
    .where(
      and(
        eq(passwordReset.tokenHash, sha256(token)),
        gt(passwordReset.expiresAt, now),
      ),
    );
  if (!row) return null;
  const cred = await getOwnerCredential(db);
  return cred &&
    cred.ownerId === row.ownerId &&
    sha256(cred.passwordHash) === row.passwordFingerprint
    ? cred
    : null;
}

import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { passwordRuleError } from "@/lib/password-rules";
import type { Db } from "../db/client";
import { account, deployment, session, user } from "../db/schema";
import { READ_COMMITTED } from "./isolation";

/**
 * The only writer of the owner's password after setup (019 FR-008, research R10, threat
 * row AC9). The auth library's own password endpoints are off (lib/server/auth.ts).
 */
export type OwnerCredential = {
  ownerId: string;
  email: string;
  accountId: string;
  passwordHash: string;
};

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export class PasswordRuleError extends Error {}

/** The owner or their password changed since the credential was read. Nothing was written. */
export class PasswordConflictError extends Error {
  constructor() {
    super("The password changed in the meantime.");
  }
}

/** The deployment owner's email-and-password credential, or null before setup. */
export async function getOwnerCredential(
  db: Db | Tx,
): Promise<OwnerCredential | null> {
  const [row] = await db
    .select({
      ownerId: user.id,
      email: user.email,
      accountId: account.id,
      passwordHash: account.password,
    })
    .from(deployment)
    .innerJoin(user, eq(user.id, deployment.ownerId))
    .innerJoin(
      account,
      and(eq(account.userId, user.id), eq(account.providerId, "credential")),
    )
    .limit(1);
  return row?.passwordHash ? { ...row, passwordHash: row.passwordHash } : null;
}

export function verifyOwnerPassword(
  cred: OwnerCredential,
  password: string,
): Promise<boolean> {
  return verifyPassword({ hash: cred.passwordHash, password });
}

/** Hashing is slow on purpose: call it only after the caller has proved their right. */
export async function hashNewPassword(password: string): Promise<string> {
  const problem = passwordRuleError(password);
  if (problem) throw new PasswordRuleError(problem);
  return hashPassword(password);
}

/**
 * Replaces the owner's password and ends their sessions (all, or all but one), in one
 * transaction. `cred` is what the caller checked; if the owner or the hash is no longer the
 * same once the row is locked, nothing is written. `within` runs in the same transaction,
 * so using up a reset link commits or rolls back with the change.
 */
export async function setOwnerPassword(
  db: Db,
  input: {
    cred: OwnerCredential;
    newHash: string;
    keepSessionId?: string;
    within?: (tx: Tx) => Promise<void>;
  },
): Promise<void> {
  const { cred, newHash, keepSessionId, within } = input;
  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ password: account.password })
      .from(account)
      .where(
        and(
          eq(account.id, cred.accountId),
          eq(account.userId, cred.ownerId),
          eq(account.providerId, "credential"),
        ),
      )
      .for("update");
    const current = await getOwnerCredential(tx);
    if (
      locked?.password !== cred.passwordHash ||
      current?.accountId !== cred.accountId
    )
      throw new PasswordConflictError();

    await within?.(tx);
    await tx
      .update(account)
      .set({ password: newHash, updatedAt: new Date() })
      .where(eq(account.id, cred.accountId));
    await tx
      .delete(session)
      .where(
        and(
          eq(session.userId, cred.ownerId),
          keepSessionId ? ne(session.id, keepSessionId) : undefined,
        ),
      );
  }, READ_COMMITTED);
}

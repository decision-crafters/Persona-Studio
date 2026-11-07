import "server-only";
import { getAuth, getDeploymentOwnerId } from "./auth";
import { fail, type ActionResult } from "./actions/result";

export class UnauthorizedError extends Error {
  readonly code = "unauthorized";
  constructor() {
    super("Sign in as the owner to continue");
  }
}

export type Owner = { ownerId: string; name: string; email: string };

/** Returns the signed-in owner, or null. Never the authorization boundary by itself in proxy.ts. */
export async function getOwner(
  requestHeaders?: Headers,
): Promise<Owner | null> {
  const h = requestHeaders ?? (await (await import("next/headers")).headers());
  const auth = await getAuth();
  const result = await auth.api.getSession({ headers: h });
  if (!result) return null;
  const ownerId = await getDeploymentOwnerId();
  if (!ownerId || result.user.id !== ownerId) return null;
  return { ownerId, name: result.user.name, email: result.user.email };
}

/**
 * The owner plus their Better Auth session id (010 research R5): an OAuth sign-in is
 * bound to the session that started it. The id is only ever stored hashed.
 */
export async function getOwnerSession(
  requestHeaders?: Headers,
): Promise<{ owner: Owner; sessionId: string } | null> {
  const h = requestHeaders ?? (await (await import("next/headers")).headers());
  const auth = await getAuth();
  const result = await auth.api.getSession({ headers: h });
  if (!result?.session?.id) return null;
  const ownerId = await getDeploymentOwnerId();
  if (!ownerId || result.user.id !== ownerId) return null;
  return {
    owner: { ownerId, name: result.user.name, email: result.user.email },
    sessionId: result.session.id,
  };
}

/** Every data operation except sign-in and first-run setup calls this (FR-029, SC-013). */
export async function requireOwner(requestHeaders?: Headers): Promise<Owner> {
  const owner = await getOwner(requestHeaders);
  if (!owner) throw new UnauthorizedError();
  return owner;
}

/** Wraps a Server Action body so a missing session becomes `{ ok:false, error:{ code:'unauthorized' } }`. */
export async function withOwner<T>(
  run: (owner: Owner) => Promise<ActionResult<T>>,
  requestHeaders?: Headers,
): Promise<ActionResult<T>> {
  let owner: Owner;
  try {
    owner = await requireOwner(requestHeaders);
  } catch (e) {
    if (e instanceof UnauthorizedError) return fail("unauthorized", e.message);
    throw e;
  }
  return run(owner);
}

/** Route-handler variant: 401 JSON per contracts/README.md. */
export async function ownerOr401(request: Request): Promise<Owner | Response> {
  const owner = await getOwner(request.headers);
  return (
    owner ?? Response.json({ error: { code: "unauthorized" } }, { status: 401 })
  );
}

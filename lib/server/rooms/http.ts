import "server-only";
import { statusFor, type ActionResult } from "../actions/result";

/**
 * Room route helpers (002 contracts/http-routes.md): an action result becomes JSON, and
 * a failure's contract reason (`issues.reason`, e.g. round_running) is the error code.
 */
export function jsonOf<T>(r: ActionResult<T>): Response {
  if (r.ok) return Response.json(r.data);
  const reason = (r.error.issues as { reason?: string } | undefined)?.reason;
  return Response.json(
    { error: { code: reason ?? r.error.code, message: r.error.message } },
    { status: statusFor[r.error.code] },
  );
}

export async function bodyOf(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

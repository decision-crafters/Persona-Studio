import { getDb } from "@/lib/server/db/client";
import { appOrigin } from "@/lib/server/mcp/oauth/app-origin";
import { getOwnerSession } from "@/lib/server/require-owner";
import { completeOAuthSignIn } from "@/lib/server/tool-service";

/**
 * OAuth callback for tool sources (010 contracts/oauth-flow.md; FR-004, FR-005, FR-016).
 *
 * The provider sends the browser here with a cross-site top-level GET, so the usual
 * Origin check can't apply. The cross-site control is the state: hashed, bound to the
 * owner's session, single-use and expiring in 10 minutes (research R5, R6). The answer
 * is always a redirect with a fixed outcome; provider text is never shown, and the code
 * in the query string doesn't leak through a Referer or a cache.
 */
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

function redirect(path: string) {
  return new Response(null, {
    status: 303,
    headers: { ...HEADERS, Location: new URL(path, appOrigin()).href },
  });
}

export async function GET(request: Request) {
  const session = await getOwnerSession(request.headers);
  if (!session) return redirect("/sign-in");
  const q = new URL(request.url).searchParams;
  const result = await completeOAuthSignIn(
    await getDb(),
    session.owner.ownerId,
    session.sessionId,
    {
      code: q.get("code"),
      state: q.get("state"),
      iss: q.get("iss"),
      error: q.get("error"),
    },
  );
  if (!result.personaId) return redirect(`/studio?oauth=${result.outcome}`);
  const params = new URLSearchParams({
    tab: "tools",
    oauth: result.outcome,
    ...(result.sourceId ? { source: result.sourceId } : {}),
  });
  return redirect(
    `/personas/${encodeURIComponent(result.personaId)}/edit?${params}`,
  );
}

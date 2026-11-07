/**
 * Cross-site request check for state-changing API routes (009 FR-012, threat-model S4).
 *
 * A browser always sends `Origin` on a cross-origin POST, and modern browsers send
 * `Sec-Fetch-Site`. A request from another site (or with an opaque `null` origin) is
 * refused before it can act with the owner's cookie. Requests with no `Origin` come from
 * non-browser clients, which can't carry the owner's cookie by accident, so they pass on
 * to the normal session check. Server actions get Next.js's own origin check.
 */
export const FORBIDDEN_ORIGIN_MESSAGE =
  "This request came from another site and was blocked.";

function allowedHosts(request: Request): Set<string> {
  const hosts = new Set<string>([new URL(request.url).host]);
  const host = request.headers.get("host");
  if (host) hosts.add(host);
  for (const raw of [
    process.env.BETTER_AUTH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL &&
      `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
    process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
  ]) {
    if (!raw) continue;
    try {
      hosts.add(new URL(raw).host);
    } catch {}
  }
  return hosts;
}

/** Returns a 403 response for a cross-site request, or null when it may continue. */
export function crossSiteRefusal(request: Request): Response | null {
  const refuse = () =>
    Response.json(
      {
        error: { code: "forbidden_origin", message: FORBIDDEN_ORIGIN_MESSAGE },
      },
      { status: 403 },
    );
  if (request.headers.get("sec-fetch-site") === "cross-site") return refuse();
  const origin = request.headers.get("origin");
  if (origin === null) return null;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return refuse(); // "null" or malformed
  }
  return host && allowedHosts(request).has(host) ? null : refuse();
}

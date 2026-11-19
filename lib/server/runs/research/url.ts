/**
 * URL normalization for research pages (007 T024, data-model research_pages.url): lower-case
 * host, no fragment, no default port, no tracking parameters, http(s) only. The same page
 * returned twice normalizes to one URL, so it is captured and charged once.
 */
const TRACKING = new Set([
  "gclid",
  "dclid",
  "fbclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "yclid",
  "_ga",
  "_gl",
  "ref_src",
]);

const isTracking = (key: string) =>
  key.toLowerCase().startsWith("utm_") || TRACKING.has(key.toLowerCase());

export function normalizeUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (!u.hostname) return null;
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  if (
    (u.protocol === "https:" && u.port === "443") ||
    (u.protocol === "http:" && u.port === "80")
  )
    u.port = "";
  const kept = [...u.searchParams.entries()].filter(([k]) => !isTracking(k));
  u.search = "";
  for (const [k, v] of kept) u.searchParams.append(k, v);
  return u.toString();
}

/**
 * Analytics reports each page's address. The reset page's holds a token (019 FR-007, threat
 * row AC4), so analytics isn't loaded there, and an event from it is dropped in case the
 * script was already running. Fragments are never reported from any page.
 */
const PRIVATE = /^\/sign-in\/reset(?:\/|$)/;

export function allowsAnalytics(pathname: string | null): boolean {
  return !PRIVATE.test(pathname ?? "");
}

export function scrubAnalyticsEvent<T extends { url: string }>(
  event: T,
): T | null {
  try {
    const url = new URL(event.url);
    if (!allowsAnalytics(url.pathname)) return null;
    url.hash = "";
    return { ...event, url: url.toString() };
  } catch {
    return null;
  }
}

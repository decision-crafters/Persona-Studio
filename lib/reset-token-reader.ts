/**
 * Takes the reset token out of the page's address (019 FR-007, AC4). The token is in the
 * fragment, so it was never sent to a server. Reading it replaces the history entry, so it
 * doesn't stay in the address bar or the browser's history.
 */
const FRAGMENT = /^#token=([A-Za-z0-9_-]{32,64})$/;

export function takeResetToken(
  location: { hash: string; pathname: string },
  history: Pick<History, "state" | "replaceState">,
): string | null {
  if (!location.hash) return null;
  const token = FRAGMENT.exec(location.hash)?.[1] ?? null;
  history.replaceState(history.state, "", location.pathname);
  return token;
}

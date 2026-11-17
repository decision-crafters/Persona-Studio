/**
 * The sign-in's suggested access (006 live check, L1): the narrowest scopes a server
 * offers. A scope is left out when a narrower variant of it (`S.x` or `S:x`) is also
 * offered, so Google Drive's full `drive` scope isn't suggested next to `drive.readonly`
 * and `drive.file`. The owner sees every offered scope and makes the final choice; this
 * only sets the default. Nothing here knows any particular server (Q12).
 */
export function narrowestScopes(advertised: readonly string[]): string[] {
  const unique = [...new Set(advertised)];
  return unique.filter(
    (scope) =>
      !unique.some(
        (other) =>
          other !== scope &&
          (other.startsWith(`${scope}.`) || other.startsWith(`${scope}:`)),
      ),
  );
}

/** At most this many scopes, each at most this long, may be chosen. */
export const MAX_SCOPES = 20;
export const MAX_SCOPE_LENGTH = 200;

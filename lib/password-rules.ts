/**
 * The password rules (019 FR-019), shared by setup, reset, change and the recovery
 * command. Sign-in doesn't apply them, so an older password always still works.
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

/** Why a new password can't be used, or null when it can. */
export function passwordRuleError(password: string): string | null {
  if (password.length < PASSWORD_MIN)
    return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX)
    return `Use at most ${PASSWORD_MAX} characters.`;
  return null;
}

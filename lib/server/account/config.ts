import { authBaseUrl } from "../mcp/oauth/app-origin";

/**
 * Whether the studio may send account email (019 research R8; FR-006, FR-014, FR-017,
 * threat row AC10). Both the callers and the sender check this, so a missed check in one
 * place can't send.
 */

/**
 * On since the owner's recorded review of 019 (FR-023, T054, accepted 2026-12-14) and T055
 * (a flood kept off the limits' lock). A literal on purpose: only a reviewed PR may change
 * it. Nothing in the environment, the database or content can. The unit test ties it to
 * the review record in `specs/019-owner-account-recovery/checklists/release-check.md`.
 */
export const ACCOUNT_RECOVERY_REVIEWED: boolean = true;

/**
 * Resend's shared sender. It needs no domain, delivers only to the Resend account's own
 * address, and is meant for testing.
 */
export const SHARED_SENDER = "Persona Studio <onboarding@resend.dev>";

type Env = Record<string, string | undefined>;

export type AccountEmail = {
  apiKey: string;
  from: string;
  sharedSender: boolean;
  /** The configured address links are built from. Always https. */
  siteOrigin: string;
};

/** https only, with no exception for localhost (owner, 2026-11-29). */
function siteOrigin(env: Env): string | null {
  // Not appOrigin(): that falls back to per-deployment and localhost addresses.
  const raw = authBaseUrl(env);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function accountEmail(
  env: Env = process.env,
  reviewed: boolean = ACCOUNT_RECOVERY_REVIEWED,
): AccountEmail | null {
  if (!reviewed) return null;
  if ((env.VERCEL || env.VERCEL_ENV) && env.VERCEL_ENV !== "production")
    return null;
  const apiKey = env.RESEND_API_KEY?.trim();
  const origin = siteOrigin(env);
  const custom = env.ACCOUNT_EMAIL_FROM?.trim();
  if (!apiKey || !origin) return null;
  if (custom && /[\r\n]/.test(custom)) return null;
  return {
    apiKey,
    from: custom || SHARED_SENDER,
    sharedSender: !custom,
    siteOrigin: origin,
  };
}

export type AccountEmailStatus = { setUp: boolean; sharedSender: boolean };

/** What Settings may show: never the key or the sender. */
export function accountEmailStatus(
  env: Env = process.env,
  reviewed: boolean = ACCOUNT_RECOVERY_REVIEWED,
): AccountEmailStatus {
  const email = accountEmail(env, reviewed);
  return { setUp: !!email, sharedSender: email?.sharedSender ?? false };
}

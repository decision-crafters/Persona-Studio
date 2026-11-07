/**
 * The deployment's own address (010 research R7, threat-model T9).
 *
 * The OAuth redirect URI is built from configuration only, never from a request's
 * `Host` header, so a spoofed header can't send an authorization code elsewhere.
 * No "server-only" import: pure, and unit-tested.
 */
type Env = Record<string, string | undefined>;

/** Better Auth's base URL (unchanged behaviour, shared with `lib/server/auth.ts`). */
export function authBaseUrl(env: Env = process.env): string | undefined {
  return (
    env.BETTER_AUTH_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined)
  );
}

export class AppOriginError extends Error {}

/**
 * The app origin: BETTER_AUTH_URL, else the Vercel production URL, else this
 * deployment's Vercel URL, else `http://localhost:3000` outside production.
 */
export function appOrigin(env: Env = process.env): string {
  const raw =
    authBaseUrl(env) ||
    (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : undefined) ||
    (env.NODE_ENV !== "production" ? "http://localhost:3000" : undefined);
  if (!raw)
    throw new AppOriginError(
      "Set BETTER_AUTH_URL so OAuth sign-in knows this deployment's address",
    );
  return new URL(raw).origin;
}

export const OAUTH_CALLBACK_PATH = "/api/tools/oauth/callback";

/** The OAuth redirect URI for this deployment. */
export function redirectUri(env: Env = process.env): string {
  return `${appOrigin(env)}${OAUTH_CALLBACK_PATH}`;
}

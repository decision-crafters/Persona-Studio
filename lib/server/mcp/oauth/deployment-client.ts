/**
 * 010 follow-up (owner, 2026-11-19): an OAuth client this deployment holds for one sign-in
 * server that doesn't let apps register themselves (Google, for example). Set all three:
 *
 *   TOOL_OAUTH_CLIENT_ISSUER  the sign-in server's issuer, e.g. https://accounts.google.com
 *   TOOL_OAUTH_CLIENT_ID      the client registered for this deployment's callback address
 *   TOOL_OAUTH_CLIENT_SECRET  its secret (optional for public clients)
 *
 * It applies only to that issuer, and only after the issuer passed the usual checks (listed
 * by the MCP server, allowed by the outbound guard). Nothing provider-specific lives in code
 * (Q12); the values live in the deployment's environment, never in the repo. The secret is
 * stored encrypted like an owner-entered one and never returned.
 */
type Env = Record<string, string | undefined>;

export type DeploymentClient = { clientId: string; clientSecret?: string };

const normalize = (issuer: string) => issuer.trim().replace(/\/+$/, "");

export function deploymentClientFor(
  issuer: string,
  env: Env = process.env,
): DeploymentClient | null {
  const configured = env.TOOL_OAUTH_CLIENT_ISSUER?.trim();
  const clientId = env.TOOL_OAUTH_CLIENT_ID?.trim();
  if (!configured || !clientId) return null;
  if (normalize(configured) !== normalize(issuer)) return null;
  const clientSecret = env.TOOL_OAUTH_CLIENT_SECRET?.trim();
  return clientSecret ? { clientId, clientSecret } : { clientId };
}

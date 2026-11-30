type Env = Record<string, string | undefined>;

/**
 * The client's address: the first X-Forwarded-For entry, trusted on Vercel (the platform
 * sets it) or elsewhere only when the named variable is "1". Null when it can't be trusted,
 * because any client can send that header. Callers hash it and never store or log it.
 */
export function clientAddress(
  headers: Headers,
  env: Env,
  trustVariable: string,
): string | null {
  const trusted = env.VERCEL === "1" || env[trustVariable] === "1";
  if (!trusted) return null;
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? first : null;
}

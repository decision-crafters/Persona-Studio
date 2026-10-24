// Neon's Vercel integration may expose POSTGRES_URL / POSTGRES_URL_NON_POOLING
// instead of DATABASE_URL / DATABASE_URL_UNPOOLED. Accept both.
export function databaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env.DATABASE_URL || env.POSTGRES_URL || undefined;
}

export function databaseUrlUnpooled(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return (
    env.DATABASE_URL_UNPOOLED ||
    env.POSTGRES_URL_NON_POOLING ||
    databaseUrl(env)
  );
}

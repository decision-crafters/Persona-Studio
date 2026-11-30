import "server-only";
import { betterAuth, APIError } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { nextCookies } from "better-auth/next-js";
import { eq, isNull } from "drizzle-orm";
import { getDb, type Db } from "./db/client";
import {
  account,
  deployment,
  rateLimit,
  session,
  user,
  verification,
  workspaceSettings,
} from "./db/schema";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/password-rules";
import { authBaseUrl } from "./mcp/oauth/app-origin";

/** The single owner of this deployment, or null before first-run setup (FR-029). */
export async function getDeploymentOwnerId(db?: Db): Promise<string | null> {
  const d = db ?? (await getDb());
  const [row] = await d
    .select({ ownerId: deployment.ownerId })
    .from(deployment)
    .limit(1);
  return row?.ownerId ?? null;
}

/**
 * Atomically records `userId` as the owner if none exists yet.
 * Returns false when another account already won the race.
 */
export async function claimOwnership(db: Db, userId: string): Promise<boolean> {
  await db.insert(deployment).values({ id: "singleton" }).onConflictDoNothing();
  const claimed = await db
    .update(deployment)
    .set({ ownerId: userId })
    .where(isNull(deployment.ownerId))
    .returning({ ownerId: deployment.ownerId });
  if (!claimed.length) return false;
  await db
    .insert(workspaceSettings)
    .values({ ownerId: userId })
    .onConflictDoNothing();
  return true;
}

/**
 * The auth library's own password endpoints, all off (019 AC9): a password changes only
 * through lib/server/account/password.ts, which is atomic and always ends other sessions.
 * - change-password lets the caller keep other sessions;
 * - request-password-reset and reset-password leave older links valid and aren't atomic;
 * - set-password and verify-password aren't used, and verify would allow guessing.
 */
const DISABLED_AUTH_PATHS = [
  "/change-password",
  "/request-password-reset",
  "/reset-password",
  "/set-password",
  "/verify-password",
];

function buildAuth(
  db: Db,
  env: Record<string, string | undefined> = process.env,
) {
  const ownerEmail = env.OWNER_EMAIL?.trim().toLowerCase() || undefined;
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: authBaseUrl(env),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
    }),
    // 009 S3 (FR-012): limits on in every environment, counted in the database so they
    // hold across serverless instances, keyed by client address so another address
    // isn't locked out. Sign-in allows 10 attempts per 5 minutes per address.
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/email": { window: 300, max: 10 },
      },
    },
    disabledPaths: DISABLED_AUTH_PATHS,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      autoSignIn: true,
    },
    databaseHooks: {
      user: {
        create: {
          // Owner bootstrap: only the first account may be created (FR-029).
          before: async (data) => {
            if (await getDeploymentOwnerId(db)) {
              throw new APIError("FORBIDDEN", {
                message:
                  "Sign-up is closed. This deployment already has an owner.",
              });
            }
            if (ownerEmail && data.email.toLowerCase() !== ownerEmail) {
              throw new APIError("FORBIDDEN", {
                message: "Only the configured owner email may complete setup.",
              });
            }
            return { data };
          },
          after: async (created) => {
            if (!(await claimOwnership(db, created.id))) {
              // Lost a concurrent setup race: remove the extra account.
              await db.delete(user).where(eq(user.id, created.id));
              throw new APIError("FORBIDDEN", {
                message: "Sign-up is closed.",
              });
            }
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof buildAuth>;
const authStore = globalThis as unknown as {
  __personaAuth?: Promise<Auth> | null;
};

export function getAuth(): Promise<Auth> {
  authStore.__personaAuth ??= getDb().then((db) => buildAuth(db));
  return authStore.__personaAuth;
}

/** Tests build an auth instance against their own database. */
export function createAuthForTests(
  db: Db,
  env: Record<string, string | undefined>,
) {
  authStore.__personaAuth = Promise.resolve(buildAuth(db, env));
  return authStore.__personaAuth;
}

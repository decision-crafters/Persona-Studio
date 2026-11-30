import { createAuthForTests } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import {
  accountEvents,
  deployment,
  passwordReset,
  user,
} from "@/lib/server/db/schema";
import { handleReset, handleResetRequest } from "@/lib/server/account/reset";

export const OWNER = "owner@example.test";
export const OLD = "old password one";
export const NEW = "new password two";
export const SITE = "https://studio.example.com";
export const ENV = {
  RESEND_API_KEY: "re_synthetic",
  BETTER_AUTH_URL: SITE,
  VERCEL: "1",
  VERCEL_ENV: "production",
  APP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};

type Mail = { to: string; subject: string; text: string };

/** A studio with an owner and two sessions, a fake provider, and work held until `settle`. */
export async function studio() {
  const db = await getDb();
  await db.delete(passwordReset);
  await db.delete(accountEvents);
  await db.delete(deployment);
  await db.delete(user);
  const auth = await createAuthForTests(db, {
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
    BETTER_AUTH_URL: "http://localhost:3000",
  });
  await auth.api.signUpEmail({
    body: { email: OWNER, password: OLD, name: "Owner" },
  });
  await auth.api.signInEmail({ body: { email: OWNER, password: OLD } });

  const mail: Mail[] = [];
  const pending: (() => Promise<void>)[] = [];
  const state = { now: new Date("2026-11-30T10:00:00Z"), status: 200 };
  const deps = {
    db: async () => db,
    env: ENV as Record<string, string | undefined>,
    reviewed: true as boolean | undefined,
    now: () => state.now,
    after: (work: () => Promise<void>) => void pending.push(work),
    send: {
      resolve: async () => ["93.184.216.34"],
      fetchImpl: (async (_: URL, init: RequestInit) => {
        mail.push(JSON.parse(String(init.body)));
        return new Response("{}", { status: state.status });
      }) as unknown as typeof fetch,
    },
  };
  const post = (path: string, body: unknown, headers: HeadersInit = {}) =>
    new Request(`${SITE}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.5",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const settle = async () => {
    while (pending.length) await pending.shift()!();
  };
  const request = (email: unknown = OWNER, headers: HeadersInit = {}) =>
    handleResetRequest(
      post("/api/account/reset-request", { email }, headers),
      deps,
    );
  const submit = (
    token: unknown,
    password: unknown = NEW,
    headers: HeadersInit = {},
  ) =>
    handleReset(post("/api/account/reset", { token, password }, headers), deps);
  const tokens = () =>
    mail.flatMap((m) => m.text.match(/#token=([\w-]+)/)?.[1] ?? []);
  /** Asks for a link and returns its token. */
  const link = async () => {
    await request();
    await settle();
    return tokens().at(-1)!;
  };
  const signsIn = (password: string) =>
    auth.api.signInEmail({ body: { email: OWNER, password } }).then(
      () => true,
      () => false,
    );
  const later = (ms: number) =>
    void (state.now = new Date(state.now.getTime() + ms));
  return {
    db,
    auth,
    deps,
    mail,
    pending,
    state,
    post,
    settle,
    request,
    submit,
    tokens,
    link,
    signsIn,
    later,
  };
}

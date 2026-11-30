import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { getTableName, gte, inArray, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { changeOwnerPassword } from "@/lib/server/account/change";
import { takeAccountEvent } from "@/lib/server/account/limits";
import { getOwnerCredential } from "@/lib/server/account/password";
import { handleReset, handleResetRequest } from "@/lib/server/account/reset";
import type { Db } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";

/**
 * 019 T053: the account recovery races, on a database with real connections (AC3, AC6).
 * PGlite has one connection, so nothing there can race.
 *
 * A race test that can't fail proves nothing, so the last two checks run a race with its
 * lock removed and expect it to break. If it doesn't, the run is inconclusive: the timing
 * never overlapped, so the passes above it don't show that the locks work either.
 */
export type RaceResult = {
  name: string;
  outcome: "pass" | "fail" | "error" | "inconclusive";
  detail: string;
};

const SITE = "https://races.example.test";
const OWNER = "owner@example.test";
const START = "the starting password";
const ENV = {
  RESEND_API_KEY: "synthetic",
  BETTER_AUTH_URL: SITE,
  VERCEL: "1",
  VERCEL_ENV: "production",
  APP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};

export const allTables = () =>
  (Object.values(schema) as unknown[]).filter((t): t is PgTable =>
    is(t, PgTable),
  );

/** The tables that hold rows. Anything but none means this isn't a throwaway database. */
export async function tablesWithRows(db: Db): Promise<string[]> {
  const found: string[] = [];
  for (const t of allTables())
    if (
      (
        await db
          .select({ one: sql`1` })
          .from(t)
          .limit(1)
      ).length
    )
      found.push(getTableName(t));
  return found;
}

/** Why this database can't be used, or null. Nothing is written before this passes. */
export async function refusal(db: Db): Promise<string | null> {
  const used = await tablesWithRows(db);
  return used.length
    ? `This database holds data (${used.length} tables, such as ${used[0]}).`
    : null;
}

/** A race's own complaint. Any other error says nothing about the code under test. */
class RaceFailure extends Error {}

/** Removes a lock from every transaction, without touching the code under test. */
export function without(db: Db, lock: "advisory" | "row"): Db {
  return new Proxy(db, {
    get(target, prop) {
      const v = Reflect.get(target, prop);
      if (prop !== "transaction")
        return typeof v === "function" ? v.bind(target) : v;
      return (fn: (tx: unknown) => unknown, config: never) =>
        target.transaction(async (tx) => {
          const t = tx as unknown as Record<string, (...a: never[]) => unknown>;
          if (lock === "advisory") t.execute = async () => ({ rows: [] });
          else {
            const select = t.select.bind(tx);
            t.select = (...a) => {
              const b = select(...a) as { from: (...x: never[]) => unknown };
              const from = b.from.bind(b);
              b.from = (...x) => {
                const q = from(...x) as { for: () => unknown };
                q.for = () => q;
                return q;
              };
              return b;
            };
          }
          return (await fn(tx)) as never;
        }, config);
    },
  });
}

async function seed(db: Db): Promise<{ ownerId: string; sessionId: string }> {
  await clear(db, made);
  const ownerId = randomUUID();
  made.owners.push(ownerId);
  await db.insert(schema.user).values({ id: ownerId, name: "O", email: OWNER });
  await db.insert(schema.account).values({
    id: randomUUID(),
    accountId: ownerId,
    providerId: "credential",
    userId: ownerId,
    password: await startHash(),
  });
  await db.insert(schema.deployment).values({ ownerId });
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  await db.insert(schema.session).values(
    ids.map((id) => ({
      id,
      token: randomUUID(),
      userId: ownerId,
      expiresAt: new Date(Date.now() + 3_600_000),
    })),
  );
  return { ownerId, sessionId: ids[0] };
}

/** What this run created, so cleaning up can't touch anything else. */
const made = { owners: [] as string[], since: new Date(0) };

export async function clear(
  db: Db,
  { owners, since }: { owners: string[]; since: Date },
) {
  // Events carry no owner. The database was empty when the run started.
  await db
    .delete(schema.accountEvents)
    .where(gte(schema.accountEvents.createdAt, since));
  if (!owners.length) return;
  await db
    .delete(schema.deployment)
    .where(inArray(schema.deployment.ownerId, owners));
  await db
    .delete(schema.passwordReset)
    .where(inArray(schema.passwordReset.ownerId, owners));
  // Accounts and sessions cascade.
  await db.delete(schema.user).where(inArray(schema.user.id, owners));
}

let cached: Promise<string> | undefined;
const startHash = () => (cached ??= hashPassword(START));

/** A studio whose provider is a list, and whose after-answer work runs at once. */
function studio(db: Db) {
  const mail: string[] = [];
  const deps = {
    db: async () => db,
    env: ENV,
    reviewed: true,
    after: (work: () => Promise<void>) => work(),
    send: {
      resolve: async () => ["93.184.216.34"],
      fetchImpl: (async (_: URL, init: RequestInit) => {
        mail.push(JSON.parse(String(init.body)).text);
        return new Response("{}");
      }) as unknown as typeof fetch,
    },
  };
  let ip = 0;
  const post = (path: string, body: unknown) =>
    new Request(`${SITE}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": `198.51.${++ip >> 8}.${ip & 255}`,
      },
      body: JSON.stringify(body),
    });
  return {
    request: () =>
      handleResetRequest(
        post("/api/account/reset-request", { email: OWNER }),
        deps,
      ),
    submit: (token: string, password: string) =>
      handleReset(post("/api/account/reset", { token, password }), deps),
    tokens: () => mail.flatMap((m) => m.match(/#token=([\w-]+)/)?.[1] ?? []),
  };
}

const times = <T>(n: number, f: (i: number) => Promise<T>) =>
  Promise.all(Array.from({ length: n }, (_, i) => f(i)));
const count = <T>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length;
function must(ok: boolean, what: string): asserts ok {
  if (!ok) throw new RaceFailure(what);
}

const NAMES = {
  link: "one link, submitted 8 times at once",
  links: "four links requested at once",
  swap: "a link used while a new one is issued",
  mixed: "a reset and a password change at once",
  change: "four password changes at once",
  messages: "20 reset requests at once, from 20 clients",
  limit: "30 takes of one limit at once",
};

export const RACES: Record<string, (dbs: Db[]) => Promise<void>> = {
  [NAMES.link]: async ([a, b]) => {
    await seed(a);
    const s = studio(a);
    const other = studio(b);
    await s.request();
    const [token] = s.tokens();
    const rs = await times(8, (i) =>
      (i % 2 ? other : s).submit(token, `new password ${i}`),
    );
    const won = rs.findIndex((r) => r.status === 200);
    must(count(rs, (r) => r.status === 200) === 1, "more or less than one won");
    must(count(rs, (r) => r.status === 400) === 7, "a loser wasn't refused");
    const cred = (await getOwnerCredential(a))!;
    must(
      await verifyPassword({
        hash: cred.passwordHash,
        password: `new password ${won}`,
      }),
      "the password isn't the winner's",
    );
    must(!(await a.select().from(schema.session)).length, "a session survived");
    must(
      !(await a.select().from(schema.passwordReset)).length,
      "the link survived",
    );
  },

  [NAMES.links]: async ([a, b]) => {
    await seed(a);
    const s = studio(a);
    const other = studio(b);
    await times(4, (i) => (i % 2 ? other : s).request());
    const tokens = [...s.tokens(), ...other.tokens()];
    must(tokens.length === 3, `${tokens.length} messages instead of 3`);
    must(
      (await a.select().from(schema.passwordReset)).length === 1,
      "more than one link row",
    );
    let worked = 0;
    for (const t of tokens)
      if ((await s.submit(t, "a fine password")).status === 200) worked++;
    must(worked === 1, `${worked} links worked`);
  },

  [NAMES.swap]: async ([a, b]) => {
    await seed(a);
    const s = studio(a);
    const other = studio(b);
    await s.request();
    const [first] = s.tokens();
    const [used] = await Promise.all([
      s.submit(first, "reset password"),
      other.request(),
    ]);
    const [second] = other.tokens();
    const again = second ? await s.submit(second, "another password") : null;
    const cred = (await getOwnerCredential(a))!;
    const is = (password: string) =>
      verifyPassword({ hash: cred.passwordHash, password });
    // If the reset won, a link issued for the old password must be dead.
    if (used.status === 200 && again?.status === 200)
      must(
        await is("another password"),
        "a second reset was reported but isn't in force",
      );
    else if (used.status === 200)
      must(await is("reset password"), "the reported reset isn't in force");
    else
      must(
        again?.status === 200 && (await is("another password")),
        "neither link worked",
      );
  },

  [NAMES.mixed]: async ([a, b]) => {
    const { ownerId, sessionId } = await seed(a);
    const s = studio(a);
    await s.request();
    const [token] = s.tokens();
    const [reset, change] = await Promise.all([
      s.submit(token, "by the link"),
      changeOwnerPassword(b, ownerId, sessionId, {
        currentPassword: START,
        newPassword: "by the form",
      }),
    ]);
    must(
      (reset.status === 200) !== change.ok,
      "both, or neither, were reported as done",
    );
    const cred = (await getOwnerCredential(a))!;
    must(
      await verifyPassword({
        hash: cred.passwordHash,
        password: change.ok ? "by the form" : "by the link",
      }),
      "the password isn't the winner's",
    );
    const left = (await a.select().from(schema.session)).map((x) => x.id);
    must(
      JSON.stringify(left) === JSON.stringify(change.ok ? [sessionId] : []),
      "the wrong sessions are left",
    );
  },

  [NAMES.change]: changes,

  [NAMES.messages]: async ([a, b]) => {
    await seed(a);
    const s = studio(a);
    const other = studio(b);
    const rs = await times(20, (i) => {
      const t = i % 2 ? other : s;
      return t.request();
    });
    must(
      rs.every((r) => r.status === 202 || r.status === 429),
      "an unexpected answer",
    );
    const sent = s.tokens().length + other.tokens().length;
    must(sent === 3, `${sent} messages instead of 3`);
  },

  [NAMES.limit]: limits,
};

async function changes([a, b]: Db[]) {
  const { ownerId, sessionId } = await seed(a);
  const rs = await times(4, (i) =>
    changeOwnerPassword(i % 2 ? b : a, ownerId, sessionId, {
      currentPassword: START,
      newPassword: `changed to ${i}`,
    }),
  );
  const won = count(rs, (r) => r.ok);
  must(won === 1, `${won} changes were reported as done`);
}

async function limits([a, b]: Db[]) {
  await clear(a, made);
  const rs = await times(30, (i) =>
    takeAccountEvent(i % 2 ? b : a, { kind: "reset_email" }),
  );
  const ok = count(rs, (r) => r.ok);
  must(ok === 3, `${ok} takes succeeded instead of 3`);
}

/** Runs every race `rounds` times over two pools, then the two with a lock removed. */
export async function runAccountRaces(
  dbs: [Db, Db],
  rounds: number,
  print: (line: string) => void,
): Promise<RaceResult[]> {
  const refused = await refusal(dbs[0]);
  if (refused) throw new Error(refused);
  made.owners = [];
  made.since = new Date();
  const results: RaceResult[] = [];
  const add = (r: RaceResult) => {
    results.push(r);
    print(`${r.outcome.toUpperCase().padEnd(12)} ${r.name}: ${r.detail}`);
  };
  try {
    for (const [name, race] of Object.entries(RACES)) {
      let problem: Problem | null = null;
      let n = 0;
      for (; n < rounds && !problem; n++)
        problem = await attempt(() => race(dbs));
      add({
        name,
        outcome: !problem ? "pass" : problem.race ? "fail" : "error",
        detail: problem ? `round ${n}: ${problem.text}` : `${rounds} rounds`,
      });
    }
    for (const [name, lock, race] of [
      ["the limit's lock removed", "advisory", limits],
      ["the password row's lock removed", "row", changes],
    ] as const) {
      const open = dbs.map((d) => without(d, lock)) as [Db, Db];
      let problem: Problem | null = null;
      let n = 0;
      for (; n < rounds * 3 && !problem; n++)
        problem = await attempt(() => race(open));
      add({
        name,
        outcome: !problem ? "inconclusive" : problem.race ? "pass" : "error",
        detail: !problem
          ? `never broke in ${n} rounds`
          : problem.race
            ? `breaks without it (round ${n}: ${problem.text})`
            : `round ${n}: ${problem.text}`,
      });
    }
  } finally {
    await clear(dbs[0], made);
  }
  return results;
}

type Problem = { race: boolean; text: string };

/** A race's own complaint in full; only the name of anything else, which can hold values. */
async function attempt(run: () => Promise<void>): Promise<Problem | null> {
  try {
    await run();
    return null;
  } catch (e) {
    return e instanceof RaceFailure
      ? { race: true, text: e.message }
      : { race: false, text: (e as Error)?.name ?? "error" };
  }
}

/**
 * 0 every race held and both locks are shown to matter; 1 a race failed; 3 nothing failed,
 * but an error or a lock that never mattered means nothing was shown either.
 */
export function exitCode(results: RaceResult[]): 0 | 1 | 3 {
  if (results.some((r) => r.outcome === "fail")) return 1;
  return results.every((r) => r.outcome === "pass") ? 0 : 3;
}

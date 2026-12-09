import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import {
  endOpenSessions,
  grantOnDecision,
  reserveGrantedCall,
  stopGrant,
} from "@/lib/server/repos/session-grants";
import { hashArgs, toolCallRowId } from "@/lib/server/repos/tool-calls";
import { exitCode, refusal, without, type RaceResult } from "./account-races";

/**
 * 027 T030 (FR-009, FR-016; SC-004): session grants under concurrency, on a database with
 * real connections. PGlite has one connection, so nothing there can race, and the checks with
 * a lock removed must come out inconclusive. Only `pnpm session-grants:races` on a
 * disposable real Postgres proves anything.
 *
 * Calls are reserved straight through `reserveGrantedCall` and decided through
 * `grantOnDecision`, the two places a grant is counted; nothing is sent to a tool.
 */
export { exitCode, refusal };
export type { RaceResult };

class RaceFailure extends Error {}
const must = (ok: boolean, text: string) => {
  if (!ok) throw new RaceFailure(text);
};

/** What this run created, so cleaning up can't touch anything else. */
const made = { owners: [] as string[] };

export async function clear(db: Db, owners: string[]) {
  // Every studio row hangs off its owner, so this takes the rest with it.
  if (owners.length)
    await db.delete(schema.user).where(inArray(schema.user.id, owners));
}

type Member = { personaId: string; toolId: string; grantId: string };
type Seeded = {
  ownerId: string;
  conversationId: string;
  sessionId: string;
  members: Member[];
};

const SERVER = "https://notes.races.example.test/mcp";
const FINGERPRINT = "race-fingerprint";

/**
 * An owner with a chat, an open session, and `members` personas each holding a read tool
 * granted in it with `used` of 25 calls used (`grantsMade` 1).
 */
async function seed(db: Db, members: number, used: number): Promise<Seeded> {
  const ownerId = randomUUID();
  made.owners.push(ownerId);
  await db
    .insert(schema.user)
    .values({ id: ownerId, name: "O", email: `${ownerId}@races.example.test` });
  const list: Member[] = [];
  let conversationId = "";
  const sessionId = randomUUID();
  for (let i = 0; i < members; i++) {
    const persona = await createPersona(db, ownerId, { name: `P${i}` });
    if (!conversationId) {
      conversationId = (await createConversation(db, ownerId, persona.id)).id;
      const now = new Date();
      await db.insert(schema.grantSessions).values({
        id: sessionId,
        ownerId,
        conversationId,
        startedAt: now,
        lastActivityAt: now,
      });
    }
    const sourceId = randomUUID();
    const toolId = randomUUID();
    await db.insert(schema.toolSources).values({
      id: sourceId,
      ownerId,
      personaId: persona.id,
      name: "Notes",
      url: SERVER,
    });
    await db.insert(schema.tools).values({
      id: toolId,
      ownerId,
      toolSourceId: sourceId,
      name: "lookup_note",
      kind: "read",
      permission: "approval",
      fingerprint: FINGERPRINT,
    });
    const grantId = randomUUID();
    await db.insert(schema.sessionReadGrants).values({
      id: grantId,
      ownerId,
      sessionId,
      personaId: persona.id,
      toolId,
      fingerprint: FINGERPRINT,
      serverUrl: SERVER,
      grantsMade: 1,
      allowance: 25,
      callsUsed: used,
    });
    list.push({ personaId: persona.id, toolId, grantId });
  }
  return { ownerId, conversationId, sessionId, members: list };
}

/** `n` reservations at once for one member, spread over the pools. */
function reserveAtOnce(
  dbs: Db[],
  s: Seeded,
  m: Member,
  n: number,
  callId: (i: number) => string = () => randomUUID(),
) {
  return Promise.all(
    Array.from({ length: n }, (_, i) =>
      reserveGrantedCall(dbs[i % dbs.length], s.ownerId, {
        conversationId: s.conversationId,
        roomRunId: null,
        messageId: `m-${i}`,
        personaId: m.personaId,
        toolId: m.toolId,
        clientUrl: SERVER,
        toolCallId: callId(i),
        args: { title: "Lamp" },
      }),
    ),
  );
}

async function grantOf(db: Db, id: string) {
  const [g] = await db
    .select()
    .from(schema.sessionReadGrants)
    .where(eq(schema.sessionReadGrants.id, id));
  return g;
}

async function grantedRows(db: Db, s: Seeded, grantId: string) {
  return db
    .select({ id: schema.toolCalls.id })
    .from(schema.toolCalls)
    .where(
      and(
        eq(schema.toolCalls.ownerId, s.ownerId),
        eq(schema.toolCalls.sessionGrantId, grantId),
        eq(schema.toolCalls.decidedBy, "session"),
      ),
    );
}

/** One call left; 8 reservations at once: exactly one runs. */
async function lastCall(dbs: Db[]) {
  const s = await seed(dbs[0], 1, 24);
  const [m] = s.members;
  const got = await reserveAtOnce(dbs, s, m, 8);
  const reserved = got.filter((r) => r === "reserved").length;
  const g = await grantOf(dbs[0], m.grantId);
  must(g.callsUsed <= g.allowance, `${g.callsUsed} calls of ${g.allowance}`);
  must(reserved === 1, `${reserved} calls reserved with one left`);
  const rows = await grantedRows(dbs[0], s, m.grantId);
  must(rows.length === reserved, "reserved ≠ rows");
}

/** Two members, each with one call left, 8 at once each (two tabs): one each. */
async function twoMembers(dbs: Db[]) {
  const s = await seed(dbs[0], 2, 24);
  const got = await Promise.all(
    s.members.map((m) => reserveAtOnce(dbs, s, m, 8)),
  );
  for (const [i, m] of s.members.entries()) {
    const reserved = got[i].filter((r) => r === "reserved").length;
    const g = await grantOf(dbs[0], m.grantId);
    must(g.callsUsed === 25, `member ${i}: ${g.callsUsed} calls of 25`);
    must(reserved === 1, `member ${i}: ${reserved} reserved with one left`);
  }
}

/** The same call sent 6 times at once (retries, a second tab): one row, counted once. */
async function sameCall(dbs: Db[]) {
  const s = await seed(dbs[0], 1, 3);
  const [m] = s.members;
  const got = await reserveAtOnce(dbs, s, m, 6, () => "the-same-call");
  const rows = await grantedRows(dbs[0], s, m.grantId);
  must(rows.length === 1, `${rows.length} rows for one call`);
  const g = await grantOf(dbs[0], m.grantId);
  must(g.callsUsed === 4, `counted ${g.callsUsed - 3} times`);
  must(
    got.every((r) => r === "reserved" || r === "replayed"),
    `refused: ${got.filter((r) => r !== "reserved" && r !== "replayed").join(", ")}`,
  );
}

/** Two cards decided with a grant at once, the allowance used: one escalation, to 75. */
async function escalateTwice(dbs: Db[]) {
  const s = await seed(dbs[0], 1, 25);
  const [m] = s.members;
  const card = async () => {
    const args = { title: `Card ${randomUUID()}` };
    const id = toolCallRowId(s.conversationId, `card-${randomUUID()}`);
    await dbs[0].insert(schema.toolCalls).values({
      id,
      ownerId: s.ownerId,
      conversationId: s.conversationId,
      messageId: `m-${randomUUID()}`,
      personaId: m.personaId,
      toolId: m.toolId,
      args,
      argsHash: hashArgs(args),
      status: "pending",
    });
    return { id, args };
  };
  const cards = [await card(), await card()];
  const made = await Promise.all(
    cards.map((c, i) =>
      dbs[i % dbs.length].transaction((tx) =>
        grantOnDecision(tx as unknown as Db, s.ownerId, {
          conversationId: s.conversationId,
          roomRunId: null,
          reviewed: true,
          personaId: m.personaId,
          toolId: m.toolId,
          callRowId: c.id,
          args: c.args,
          // Both cards were shown with the second grant's 50.
          offered: 50,
        }),
      ),
    ),
  );
  const g = await grantOf(dbs[0], m.grantId);
  must(
    g.grantsMade === 2 && g.allowance === 75,
    `${g.grantsMade} grants, an allowance of ${g.allowance}`,
  );
  // CodeRabbit, #137: one decision wins; the other leaves its card plain. A lost update shows
  // as two wins with one count.
  const wins = made.filter(Boolean).length;
  must(wins === 1, `${wins} decisions made the grant`);
  const rows = await grantedCards(dbs[0], s, m.grantId);
  must(rows === 1, `${rows} cards under the grant`);
  must(g.callsUsed === 26, `${g.callsUsed} calls counted, not 26`);
}

async function grantedCards(db: Db, s: Seeded, grantId: string) {
  return (
    await db
      .select({ id: schema.toolCalls.id })
      .from(schema.toolCalls)
      .where(
        and(
          eq(schema.toolCalls.ownerId, s.ownerId),
          eq(schema.toolCalls.sessionGrantId, grantId),
          eq(schema.toolCalls.status, "pending"),
        ),
      )
  ).length;
}

/** The first row's `s` column of a raw result (either driver's result shape). */
function firstText(result: unknown): string {
  const rows = Array.isArray(result)
    ? result
    : ((result as { rows?: unknown[] }).rows ?? []);
  return String((rows[0] as { s?: unknown } | undefined)?.s ?? "");
}

/**
 * Whether a row's 32-bit `xmin` had committed in a snapshot (`pg_current_snapshot()`, as
 * text "xmin:xmax:xip,…", 64-bit). The row's id takes the epoch nearest the snapshot's.
 */
export function committedIn(snapshot: string, xmin: string): boolean {
  const [lo, hi, list] = snapshot.split(":");
  const smin = BigInt(lo);
  const smax = BigInt(hi);
  const inProgress = new Set((list ?? "").split(",").filter(Boolean));
  const span = BigInt(2 ** 32);
  // The epoch that puts the row's id nearest the snapshot's xmax.
  let x = (smax / span) * span + BigInt(xmin);
  if (x - smax > span / BigInt(2)) x -= span;
  else if (smax - x > span / BigInt(2)) x += span;
  if (x < smin) return true;
  return x < smax && !inProgress.has(x.toString());
}

/**
 * As 022's, a change raced against four reservations, but judged by what had committed when
 * the change took effect (CodeRabbit, #137), not by comparing transaction ids. Inside the
 * change's transaction, right after its write, it takes a snapshot. Every call reserved in the
 * race must be visible in it: committed before the change took hold of the row it changed.
 * A call that read the old state and committed after is late. Once the change has returned,
 * one more call is refused. No clock is read.
 */
async function changeAgainst(
  dbs: Db[],
  change: (tx: Db, s: Seeded) => Promise<boolean>,
) {
  const s = await seed(dbs[0], 1, 0);
  const [m] = s.members;
  let snapshot = "";
  let wrote = false;
  await Promise.all([
    reserveAtOnce(dbs, s, m, 4),
    dbs[dbs.length - 1].transaction(async (t) => {
      const tx = t as unknown as Db;
      wrote = await change(tx, s);
      snapshot = firstText(
        await tx.execute(sql`SELECT pg_current_snapshot()::text AS s`),
      );
    }),
  ]);
  must(wrote, "the change wrote nothing");
  const calls = await dbs[0].execute(
    sql`SELECT xmin::text AS s FROM tool_calls
        WHERE owner_id = ${s.ownerId} AND session_grant_id = ${m.grantId}`,
  );
  const rows = Array.isArray(calls)
    ? calls
    : ((calls as { rows?: unknown[] }).rows ?? []);
  const late = rows.filter(
    (r) => !committedIn(snapshot, String((r as { s: unknown }).s)),
  );
  must(late.length === 0, `${late.length} calls committed after the change`);
  const [after] = await reserveAtOnce(dbs, s, m, 1);
  must(after !== "reserved", "a call was reserved after the change returned");
}

const stopDuring = (dbs: Db[]) =>
  changeAgainst(dbs, (tx, s) =>
    stopGrant(tx, s.ownerId, { grantId: s.members[0].grantId }),
  );
const endDuring = (dbs: Db[]) =>
  changeAgainst(
    dbs,
    async (tx, s) =>
      (await endOpenSessions(tx, s.ownerId, {
        conversationId: s.conversationId,
      })) > 0,
  );

export const RACES: Record<string, (dbs: Db[]) => Promise<void>> = {
  "one call left, 8 at once": lastCall,
  "two members, one call left each": twoMembers,
  "the same call at once": sameCall,
  "two grants decided at once": escalateTwice,
  "Stop allowing during reservations": stopDuring,
  "End session during reservations": endDuring,
};

/**
 * The owner's #136 review: the copied-passage check reads the session's text on every granted
 * call, under the grant's lock. Times 20 calls one after another in an empty session and in
 * one holding `results` tool results of about 1,500 characters each. A measure, not a race.
 */
export async function measureLongSession(
  db: Db,
  results = 400,
): Promise<string> {
  const time = async (s: Seeded) => {
    const [m] = s.members;
    const started = performance.now();
    for (let i = 0; i < 20; i++) {
      const r = await reserveAtOnce([db], s, m, 1);
      if (r[0] !== "reserved") throw new Error(`not reserved: ${r[0]}`);
    }
    return (performance.now() - started) / 20;
  };
  const empty = await time(await seed(db, 1, 0));
  const long = await seed(db, 1, 0);
  const words = Array.from({ length: 250 }, (_, i) => `w${i.toString(36)}`);
  const text = (k: number) =>
    Array.from(
      { length: 250 },
      (_, j) => words[(k * 31 + j * 7 + ((k * j) % 13)) % words.length],
    ).join(" ");
  const now = new Date();
  for (let k = 0; k < results; k += 100)
    await db.insert(schema.toolCalls).values(
      Array.from({ length: Math.min(100, results - k) }, (_, j) => ({
        id: `seed-${randomUUID()}`,
        ownerId: long.ownerId,
        conversationId: long.conversationId,
        messageId: `seed-${k + j}`,
        personaId: long.members[0].personaId,
        toolId: long.members[0].toolId,
        args: {},
        argsHash: "seed",
        status: "completed" as const,
        result: { content: [{ type: "text", text: text(k + j) }] },
        finishedAt: now,
      })),
    );
  const full = await time(long);
  return `${results} results: ${full.toFixed(1)} ms a call (an empty session: ${empty.toFixed(1)} ms)`;
}

type Problem = { race: boolean; text: string };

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

/** Runs every race `rounds` times over the pools, then three with the row locks removed. */
export async function runSessionGrantRaces(
  dbs: Db[],
  rounds: number,
  print: (line: string) => void,
): Promise<RaceResult[]> {
  const refused = await refusal(dbs[0]);
  if (refused) throw new Error(refused);
  made.owners = [];
  const results: RaceResult[] = [];
  const add = (r: RaceResult) => {
    results.push(r);
    print(`${r.outcome.toUpperCase().padEnd(12)} ${r.name}: ${r.detail}`);
  };
  try {
    for (const [name, race] of Object.entries(RACES)) {
      let problem: Problem | null = null;
      let n = 0;
      const started = Date.now();
      for (; n < rounds && !problem; n++)
        problem = await attempt(() => race(dbs));
      add({
        name,
        outcome: !problem ? "pass" : problem.race ? "fail" : "error",
        detail: problem
          ? `round ${n}: ${problem.text}`
          : `${rounds} rounds, ${Math.round((Date.now() - started) / rounds)} ms a round`,
      });
    }
    for (const [name, race] of [
      ["the grant's lock removed (one call left)", lastCall],
      ["the grant's lock removed (two grants decided)", escalateTwice],
      ["the session's lock removed (End session)", endDuring],
    ] as const) {
      const open = dbs.map((d) => without(d, "row"));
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
    print(`MEASURE      a long session: ${await measureLongSession(dbs[0])}`);
  } finally {
    await clear(dbs[0], made.owners);
  }
  return results;
}

import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";
import { ROOM_REPLY_CAP, ROOM_ROUND_CAP } from "@/lib/server/mcp/policy";
import { createPersona } from "@/lib/server/repos/personas";
import {
  replaceRoomPreapproval,
  reserveRoomCall,
  turnOffRoomPreapproval,
} from "@/lib/server/repos/room-preapprovals";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { startRound, stopRound } from "@/lib/server/rooms/rounds";
import { createRoom } from "@/lib/server/rooms/service";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { exitCode, refusal, without, type RaceResult } from "./account-races";

/**
 * 022 T023 (FR-006, SC-003; research R2): a room's caps under concurrency, on a database with
 * real connections. PGlite has one connection, so nothing there can race, and the last two
 * checks (a lock removed) must come out inconclusive. Only `pnpm rooms:preapproval-races`
 * on a disposable real Postgres proves anything.
 *
 * Every call here is reserved straight through `reserveRoomCall`, the one place the caps are
 * counted; nothing is sent to a tool.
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

type Seeded = {
  ownerId: string;
  roomId: string;
  roundId: string;
  conversationId: string;
  personaId: string;
  toolId: string;
};

/** An owner with a two-member room, a confirmed read tool, and a running round. */
async function seed(db: Db): Promise<Seeded> {
  const ownerId = randomUUID();
  made.owners.push(ownerId);
  await db
    .insert(schema.user)
    .values({ id: ownerId, name: "O", email: `${ownerId}@races.example.test` });
  const enabled = await setRoomsEnabled(db, ownerId, { enabled: true });
  if (!enabled.ok) throw new Error("rooms");
  const a = await createPersona(db, ownerId, { name: "Ada" });
  const b = await createPersona(db, ownerId, { name: "Bea" });
  const sourceId = randomUUID();
  const toolId = randomUUID();
  const serverUrl = "https://notes.races.example.test/mcp";
  await db.insert(schema.toolSources).values({
    id: sourceId,
    ownerId,
    personaId: a.id,
    name: "Notes",
    url: serverUrl,
  });
  await db.insert(schema.tools).values({
    id: toolId,
    ownerId,
    toolSourceId: sourceId,
    name: "lookup_note",
    kind: "read",
    permission: "approval",
    fingerprint: "race-fingerprint",
  });
  const room = await createRoom(db, ownerId, {
    name: "Race room",
    personaIds: [a.id, b.id],
  });
  if (!room.ok) throw new Error("room");
  const roomId = room.data.roomId;
  await replaceRoomPreapproval(db, ownerId, roomId, [
    {
      personaId: a.id,
      toolId,
      fingerprint: "race-fingerprint",
      serverUrl,
    },
  ]);
  const round = await startRound(db, ownerId, {
    roomId,
    kind: "message",
    message: { id: `u-${randomUUID()}`, text: "Race" },
  });
  if (!round.ok) throw new Error("round");
  const conversation = await getRoomConversation(db, ownerId, roomId);
  return {
    ownerId,
    roomId,
    roundId: round.data.roundId,
    conversationId: conversation!.id,
    personaId: a.id,
    toolId,
  };
}

/** `n` reservations at once, spread over the pools, each for `message(i)`'s reply. */
async function reserveAtOnce(
  dbs: Db[],
  s: Seeded,
  n: number,
  message: (i: number) => string,
  callId: (i: number) => string = () => randomUUID(),
): Promise<boolean[]> {
  return Promise.all(
    Array.from({ length: n }, (_, i) =>
      reserveRoomCall(dbs[i % dbs.length], s.ownerId, {
        roomId: s.roomId,
        roundId: s.roundId,
        conversationId: s.conversationId,
        messageId: message(i),
        personaId: s.personaId,
        toolId: s.toolId,
        toolCallId: callId(i),
        args: { title: "Lamp" },
      }),
    ),
  );
}

async function roomRows(db: Db, s: Seeded) {
  return db
    .select({ messageId: schema.toolCalls.messageId })
    .from(schema.toolCalls)
    .where(
      and(
        eq(schema.toolCalls.ownerId, s.ownerId),
        eq(schema.toolCalls.roomRoundId, s.roundId),
        eq(schema.toolCalls.decidedBy, "room"),
      ),
    );
}

const tally = (rows: { messageId: string }[]) =>
  Math.max(
    0,
    ...Object.values(
      rows.reduce<Record<string, number>>((m, r) => {
        m[r.messageId] = (m[r.messageId] ?? 0) + 1;
        return m;
      }, {}),
    ),
  );

/** Three replies make 4 calls each at once: 8 in the round, at most 4 in any reply. */
async function roundCap(dbs: Db[]) {
  const s = await seed(dbs[0]);
  const got = await reserveAtOnce(dbs, s, 12, (i) => `m-${i % 3}`);
  const rows = await roomRows(dbs[0], s);
  must(
    rows.length <= ROOM_ROUND_CAP,
    `${rows.length} calls in a round of ${ROOM_ROUND_CAP}`,
  );
  must(rows.length === got.filter(Boolean).length, "reserved ≠ rows");
  must(tally(rows) <= ROOM_REPLY_CAP, `${tally(rows)} calls in one reply`);
}

/** One reply makes 8 calls at once: 4 reserved. */
async function replyCap(dbs: Db[]) {
  const s = await seed(dbs[0]);
  const got = await reserveAtOnce(dbs, s, 8, () => "m-one");
  const rows = await roomRows(dbs[0], s);
  must(
    rows.length <= ROOM_REPLY_CAP,
    `${rows.length} calls in a reply of ${ROOM_REPLY_CAP}`,
  );
  must(rows.length === got.filter(Boolean).length, "reserved ≠ rows");
}

/** The same call sent 6 times at once (retries, a second tab): one row. */
async function sameCall(dbs: Db[]) {
  const s = await seed(dbs[0]);
  await reserveAtOnce(
    dbs,
    s,
    6,
    () => "m-same",
    () => "the-same-call",
  );
  const rows = await roomRows(dbs[0], s);
  must(rows.length === 1, `${rows.length} rows for one call`);
}

/**
 * The owner's #104 and #105 reviews: a change raced against reservations. Four calls race the
 * change (under both caps, so neither cap can refuse anything here). Two checks, neither
 * reading a clock:
 * - every call reserved in the race was written by a transaction older than the change's
 *   (Postgres hands out transaction ids in order, and a reservation holds the room's or the
 *   round's lock from its read to its commit, so with the lock each one commits before the
 *   change starts writing; without it, a call that read the old state and wrote after the
 *   change shows a newer id);
 * - once the change has returned, one more call, for a new reply, is refused.
 */
/** The `x` column of a raw result, as transaction ids (either driver's result shape). */
function xids(result: unknown): bigint[] {
  const rows = Array.isArray(result)
    ? result
    : ((result as { rows?: unknown[] }).rows ?? []);
  return rows.map((r) => BigInt(String((r as { x: unknown }).x)));
}

async function changeAgainst(
  dbs: Db[],
  change: (s: Seeded) => Promise<void>,
  changedRow: (s: Seeded) => ReturnType<typeof sql>,
) {
  const s = await seed(dbs[0]);
  await Promise.all([reserveAtOnce(dbs, s, 4, (i) => `m-${i % 2}`), change(s)]);
  const changed = xids(await dbs[0].execute(changedRow(s)));
  must(changed.length === 1, "the change wrote nothing");
  const calls = xids(
    await dbs[0].execute(
      sql`SELECT xmin::text AS x FROM tool_calls
        WHERE owner_id = ${s.ownerId} AND room_round_id = ${s.roundId}
          AND decided_by = 'room'`,
    ),
  );
  const late = calls.filter((x) => x > changed[0]);
  must(late.length === 0, `${late.length} calls written after the change`);
  const [after] = await reserveAtOnce(dbs, s, 1, () => "m-after");
  must(!after, "a call was reserved after the change returned");
}

const switchOff = (dbs: Db[]) =>
  changeAgainst(
    dbs,
    (s) => turnOffRoomPreapproval(dbs[dbs.length - 1], s.ownerId, s.roomId),
    (s) =>
      sql`SELECT xmin::text AS x FROM room_read_preapprovals
          WHERE owner_id = ${s.ownerId} AND room_id = ${s.roomId}`,
  );
const roundStop = (dbs: Db[]) =>
  changeAgainst(
    dbs,
    async (s) => {
      await stopRound(dbs[dbs.length - 1], s.ownerId, {
        roomId: s.roomId,
        roundId: s.roundId,
      });
    },
    (s) =>
      sql`SELECT xmin::text AS x FROM room_rounds
          WHERE owner_id = ${s.ownerId} AND id = ${s.roundId}`,
  );

export const RACES: Record<string, (dbs: Db[]) => Promise<void>> = {
  "8 a round, across replies": roundCap,
  "4 a reply": replyCap,
  "the same call at once": sameCall,
  "the switch turned off during reservations": switchOff,
  "the round stopped during reservations": roundStop,
};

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

/** Runs every race `rounds` times over the pools, then three of them with the row locks removed. */
export async function runRoomPreapprovalRaces(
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
      for (; n < rounds && !problem; n++)
        problem = await attempt(() => race(dbs));
      add({
        name,
        outcome: !problem ? "pass" : problem.race ? "fail" : "error",
        detail: problem ? `round ${n}: ${problem.text}` : `${rounds} rounds`,
      });
    }
    for (const [name, race] of [
      ["the round's lock removed (8 a round)", roundCap],
      ["the round's lock removed (4 a reply)", replyCap],
      ["the room's lock removed (switch turned off)", switchOff],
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
  } finally {
    await clear(dbs[0], made.owners);
  }
  return results;
}

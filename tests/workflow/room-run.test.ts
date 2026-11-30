import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { start } from "workflow/api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encryptSecret } from "@/lib/server/crypto";
import { getDb } from "@/lib/server/db/client";
import { roomOutcomes, roomRounds, toolSources } from "@/lib/server/db/schema";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { listMessages } from "@/lib/server/repos/conversations";
import { getRoomRun } from "@/lib/server/repos/room-runs";
import { setFacilitator } from "@/lib/server/rooms/service";
import { startRun, stopRun } from "@/lib/server/rooms/runs/service";
import { roomRunWorkflow } from "@/lib/server/rooms/runs/workflow";
import { setupRoom } from "../integration/rooms-helpers";

/**
 * 003 T008–T010 (US1; SC-004; threat rows RN4, RN6): a room run on the engine, in-process
 * on the Local World, with the mock model. It runs its rounds without the owner and drafts
 * once; starting it again repeats no turn; its event log carries no credential.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";
const SECRET = `Bearer room-run-secret-${randomUUID()}`;

describe("room run workflow", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;

  const waitForEnd = async (runId: string, tries = 600) => {
    // The end is saved before the draft, as two steps. A run with no draft (stopped) is
    // given 5 seconds after its end, not after the test started waiting.
    let sinceEnd = 0;
    for (let i = 0; i < tries; i++) {
      const r = await getRoomRun(ctx.db, ctx.ownerId, runId);
      if (r?.roomRun.endedAt && (r.roomRun.outcomeId || ++sinceEnd > 50))
        return r;
      await new Promise((res) => setTimeout(res, 100));
    }
    throw new Error("run didn't end");
  };
  const replies = async () => {
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    return (await listMessages(ctx.db, ctx.ownerId, conversation!.id)).filter(
      (m) => m.role === "assistant",
    );
  };

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener", "Host"], {
      db: await getDb(),
    });
    await setFacilitator(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      personaId: ctx.personas.Host,
    });
    // A member's tool source holds a credential (its tools are off, so the run may start);
    // it must never reach the engine's event log (RN6).
    await ctx.db.insert(toolSources).values({
      id: randomUUID(),
      ownerId: ctx.ownerId,
      personaId: ctx.personas.Keeper,
      name: "Notes",
      url: "https://mcp.example/mcp",
      authMethod: "header",
      authHeaderName: "Authorization",
      authHeaderCiphertext: encryptSecret(SECRET),
    });
  });
  afterAll(() => {});

  it("runs 3 rounds without the owner, ends at the round limit and drafts once", async () => {
    const r = await startRun(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      goal: "Agree on a lamp schedule",
      limits: { rounds: 3 },
    });
    if (!r.ok) throw new Error(r.error.message);
    const end = await waitForEnd(r.data.runId);
    expect(end.roomRun).toMatchObject({
      endReason: "round_limit",
      roundsDone: 3,
      outcomeId: expect.any(String),
    });
    expect(end.run.status).toBe("complete");
    const rounds = await ctx.db
      .select()
      .from(roomRounds)
      .where(eq(roomRounds.runId, r.data.runId));
    expect(
      rounds
        .sort((a, b) => a.runPosition! - b.runPosition!)
        .map((x) => [x.runPosition, x.kind, x.style, x.status]),
    ).toEqual([
      [1, "message", "independent", "complete"],
      [2, "discuss", "in_turn", "complete"],
      [3, "discuss", "in_turn", "complete"],
    ]);
    // The facilitator opens and closes every round; one reply per slot.
    for (const round of rounds) {
      expect(round.speakers[0]).toEqual({
        personaId: ctx.personas.Host,
        turn: "open",
      });
      expect(round.speakers.at(-1)).toEqual({
        personaId: ctx.personas.Host,
        turn: "close",
      });
    }
    const all = await replies();
    for (const round of rounds)
      expect(
        all.filter((m) => m.metadata?.roomRoundId === round.id),
      ).toHaveLength(round.speakers.length);
    // One draft, by the facilitator, following 002's HOLD rules (the mock agrees).
    const drafts = await ctx.db
      .select()
      .from(roomOutcomes)
      .where(eq(roomOutcomes.roomId, ctx.roomId));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      id: end.roomRun.outcomeId,
      draftedByPersonaId: ctx.personas.Host,
    });
  });

  it("starting the same run again repeats no turn (RN4)", async () => {
    const r = await startRun(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      goal: "Agree on a lamp schedule",
      limits: { rounds: 1 },
    });
    if (!r.ok) throw new Error(r.error.message);
    await waitForEnd(r.data.runId);
    const before = (await replies()).length;
    const again = await start(roomRunWorkflow, [r.data.runId]);
    expect(await again.returnValue).toEqual({ skipped: true });
    expect((await replies()).length).toBe(before);
  });

  it("the owner's stop ends the run stopped, with no draft", async () => {
    const r = await startRun(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      goal: "Agree on a lamp schedule",
      limits: { rounds: 20 },
    });
    if (!r.ok) throw new Error(r.error.message);
    const stopped = await stopRun(ctx.db, ctx.ownerId, { runId: r.data.runId });
    expect(stopped.ok).toBe(true);
    const end = await waitForEnd(r.data.runId);
    expect(end.roomRun).toMatchObject({
      endReason: "stopped",
      outcomeId: null,
    });
    expect(end.run.status).toBe("stopped");
  });

  it("no credential reaches the workflow event log (RN6)", () => {
    const root = fileURLToPath(
      new URL("../../.workflow-data/", import.meta.url),
    );
    let files = 0;
    let control = 0;
    const leaks: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) {
          walk(p);
          continue;
        }
        files++;
        const raw = readFileSync(p);
        const views = [raw.toString("utf8")];
        for (const m of views[0].match(/[A-Za-z0-9+/=]{40,}/g) ?? []) {
          const b = Buffer.from(m, "base64");
          views.push(b.toString("utf8"));
          try {
            views.push(gunzipSync(b).toString("utf8"));
          } catch {}
        }
        if (views.some((v) => v.includes(SECRET.slice(7)))) leaks.push(p);
        // Positive control: the room's run ids are in the log, so the scan reads it.
        if (views.some((v) => v.includes("roomRunWorkflow"))) control++;
      }
    };
    walk(root);
    expect(files).toBeGreaterThan(0);
    expect(control).toBeGreaterThan(0);
    expect(leaks).toEqual([]);
  });
});

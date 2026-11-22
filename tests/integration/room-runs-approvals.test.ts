import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { getRoomRun } from "@/lib/server/repos/room-runs";
import { startRun } from "@/lib/server/rooms/runs/service";
import {
  decideRunApproval,
  listAwaitingRoomRuns,
} from "@/lib/server/rooms/runs/decide";
import { markAwaiting } from "@/lib/server/rooms/runs/approvals";
import {
  beginRoomRun,
  beginRunRound,
  endRun,
  memberTurn,
} from "@/lib/server/rooms/runs/steps";
import { startFakeMcpServer } from "../fake-mcp/server";
import { setupRoom } from "./rooms-helpers";
import { seedUser } from "./helpers";

/**
 * 003 T019 (US2; research R4; threat rows RN1, RN3): the owner's decision on a paused
 * run. The server checks the run and the waiting cards before it wakes the run, and only
 * one decision wins. The engine is replaced by a recorder; the workflow tests drive the
 * real one.
 */
vi.mock("@/lib/server/mcp/policy", async (orig) => ({
  ...(await orig<typeof import("@/lib/server/mcp/policy")>()),
  ROOM_RUN_APPROVALS_REVIEWED: true,
}));
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

describe("deciding a paused room run", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const noEngine = {
    start: async (runId: string) => ({ runId: `wrun-${runId}` }),
    cancel: async () => {},
  };

  /** A run paused on Keeper's card, as the workflow leaves it. */
  const pausedRun = async () => {
    const r = await startRun(
      ctx.db,
      ctx.ownerId,
      {
        roomId: ctx.roomId,
        goal: "Check the note about the lamp",
        limits: { rounds: 1 },
      },
      noEngine,
    );
    if (!r.ok) throw new Error(r.error.message);
    const runId = r.data.runId;
    await beginRoomRun(runId);
    const round = await beginRunRound(runId, 1);
    const slot = round.slots.findIndex(
      (s) => s.personaId === ctx.personas.Keeper,
    );
    const turn = await memberTurn(runId, round.roundId, slot);
    expect(turn.status).toBe("awaiting_approval");
    const pause = await markAwaiting(runId, round.roundId, slot, 1);
    if ("ended" in pause) throw new Error("ended");
    return { runId, token: pause.token, approvalIds: turn.approvalIds! };
  };

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"]);
    fake = await startFakeMcpServer({ requireAuth: "Bearer run-test" });
    const added = await addToolSource(ctx.db, ctx.ownerId, {
      personaId: ctx.personas.Keeper,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer run-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(ctx.db, ctx.ownerId, { id: added.data.id });
    const [source] = await listToolSourcesWithTools(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Keeper,
    );
    const lookup = source.tools.find((t) => t.name === "lookup_note")!;
    await setToolPermission(ctx.db, ctx.ownerId, {
      toolId: lookup.id,
      permission: "approval",
    });
  });
  afterAll(() => fake.close());

  it("a paused run is listed for the owner, and one decision wakes it once (RN3)", async () => {
    const { runId, token, approvalIds } = await pausedRun();
    const row = await getRoomRun(ctx.db, ctx.ownerId, runId);
    expect(row?.run.status).toBe("awaiting_approval");
    const hours =
      (row!.roomRun.approvalDeadline!.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    const inbox = await listAwaitingRoomRuns(ctx.db, ctx.ownerId);
    expect(inbox.ok && inbox.data).toEqual([
      expect.objectContaining({
        runId,
        roomId: ctx.roomId,
        personaId: ctx.personas.Keeper,
        cards: [
          expect.objectContaining({
            approvalId: approvalIds[0],
            toolName: expect.stringMatching(/lookup_note$/),
          }),
        ],
      }),
    ]);

    const woken: { token: string; payload: unknown }[] = [];
    const resume = async (t: string, payload: unknown) => {
      woken.push({ token: t, payload });
    };
    const decision = {
      runId,
      approvals: [{ approvalId: approvalIds[0], approved: true }],
    };
    // Two decisions at once (the room card and the inbox): exactly one wins.
    const [a, b] = await Promise.all([
      decideRunApproval(ctx.db, ctx.ownerId, decision, { resume }),
      decideRunApproval(ctx.db, ctx.ownerId, decision, { resume }),
    ]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(woken).toEqual([
      { token, payload: { approvals: decision.approvals } },
    ]);
    // A late decision is refused too.
    const late = await decideRunApproval(ctx.db, ctx.ownerId, decision, {
      resume,
    });
    expect(!late.ok && late.error.code).toBe("conflict");
    expect(woken).toHaveLength(1);
    await endRun(runId, "stopped");
  });

  it("refuses decisions that don't answer exactly the waiting cards, or aren't the owner's", async () => {
    const { runId, approvalIds } = await pausedRun();
    const resume = vi.fn(async () => {});
    const wrong = await decideRunApproval(
      ctx.db,
      ctx.ownerId,
      { runId, approvals: [{ approvalId: "not-a-card", approved: true }] },
      { resume },
    );
    expect(!wrong.ok && wrong.error.code).toBe("invalid_input");
    const twice = await decideRunApproval(
      ctx.db,
      ctx.ownerId,
      {
        runId,
        approvals: [
          { approvalId: approvalIds[0], approved: true },
          { approvalId: approvalIds[0], approved: false },
        ],
      },
      { resume },
    );
    expect(twice.ok).toBe(false);
    const stranger = await decideRunApproval(
      ctx.db,
      await seedUser(),
      { runId, approvals: [{ approvalId: approvalIds[0], approved: true }] },
      { resume },
    );
    expect(stranger.ok).toBe(false);
    expect(resume).not.toHaveBeenCalled();
    expect((await getRoomRun(ctx.db, ctx.ownerId, runId))?.run.status).toBe(
      "awaiting_approval",
    );
    await endRun(runId, "stopped");
  });

  it("if the run can't be woken, it stays waiting so the owner can try again", async () => {
    const { runId, approvalIds } = await pausedRun();
    const r = await decideRunApproval(
      ctx.db,
      ctx.ownerId,
      { runId, approvals: [{ approvalId: approvalIds[0], approved: false }] },
      {
        resume: async () => {
          throw new Error("hook not found");
        },
      },
    );
    expect(!r.ok && r.error.code).toBe("internal");
    expect((await getRoomRun(ctx.db, ctx.ownerId, runId))?.run.status).toBe(
      "awaiting_approval",
    );
    await endRun(runId, "stopped");
  });
});

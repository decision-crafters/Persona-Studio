import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getRun, start } from "workflow/api";
import { waitForHook, waitForSleep } from "@workflow/vitest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { toolCalls } from "@/lib/server/db/schema";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { getRoomConversation } from "@/lib/server/repos/rooms";
import { listMessages } from "@/lib/server/repos/conversations";
import * as repo from "@/lib/server/repos/room-runs";
import { setWorkflowRunId } from "@/lib/server/repos/research";
import { decideRunApproval } from "@/lib/server/rooms/runs/decide";
import { roomRunWorkflow } from "@/lib/server/rooms/runs/workflow";
import { startFakeMcpServer } from "../fake-mcp/server";
import { setupRoom } from "../integration/rooms-helpers";

/**
 * 003 T018 (US2; Q2, research R4; SC-002; threat rows RN1, RN3): a member's tool card
 * pauses the whole run on the engine. Nothing else runs while it waits; approve runs the
 * call once, decline never, and past the deadline nothing runs and the run ends expired.
 * The run is created directly (as startRun does once the Q14 gate is on): `vi.mock()`
 * can't reach workflow tests.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "500";

describe("room run approval pause", () => {
  let ctx: Awaited<ReturnType<typeof setupRoom>>;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const lookups = () =>
    fake.calls.filter((c) => c.name === "lookup_note").length;

  const startPausing = async () => {
    const { runId } = await repo.createRoomRun(ctx.db, ctx.ownerId, {
      roomId: ctx.roomId,
      goal: "Check the note about the lamp",
      limits: { rounds: 1, minutes: 30, tokens: 200_000 },
    });
    expect(
      await repo.claimRoomForRun(ctx.db, ctx.ownerId, ctx.roomId, runId),
    ).toBe(true);
    const run = await start(roomRunWorkflow, [runId]);
    await setWorkflowRunId(ctx.db, ctx.ownerId, runId, run.runId);
    // The run reaches Keeper's card and waits.
    let token: string | null = null;
    for (let i = 0; i < 600 && !token; i++) {
      const row = await repo.getRoomRun(ctx.db, ctx.ownerId, runId);
      if (row?.run.status === "awaiting_approval")
        token = row.roomRun.pendingToolCallId;
      else await new Promise((r) => setTimeout(r, 100));
    }
    if (!token) throw new Error("the run didn't pause");
    await waitForHook(run, { token });
    return { runId, run, token };
  };
  const assistantReplies = async () => {
    const conversation = await getRoomConversation(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
    );
    return (await listMessages(ctx.db, ctx.ownerId, conversation!.id)).filter(
      (m) => m.role === "assistant",
    );
  };
  const pendingCard = async () => {
    const own = (await assistantReplies()).findLast(
      (m) => m.authorPersonaId === ctx.personas.Keeper,
    )!;
    const part = (
      own.parts as { type: string; state?: string; approval?: { id: string } }[]
    ).find(
      (p) => p.type === "dynamic-tool" && p.state === "approval-requested",
    );
    return { own, approvalId: part!.approval!.id };
  };
  const waitForEnd = async (runId: string) => {
    for (let i = 0; i < 600; i++) {
      const row = await repo.getRoomRun(ctx.db, ctx.ownerId, runId);
      if (row?.roomRun.endedAt) return row;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("run didn't end");
  };

  beforeAll(async () => {
    ctx = await setupRoom(["Keeper", "Gardener"], { db: await getDb() });
    fake = await startFakeMcpServer({ requireAuth: "Bearer run-approvals" });
    const added = await addToolSource(ctx.db, ctx.ownerId, {
      personaId: ctx.personas.Keeper,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer run-approvals",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(ctx.db, ctx.ownerId, { id: added.data.id });
    const [source] = await listToolSourcesWithTools(
      ctx.db,
      ctx.ownerId,
      ctx.personas.Keeper,
    );
    await setToolPermission(ctx.db, ctx.ownerId, {
      toolId: source.tools.find((t) => t.name === "lookup_note")!.id,
      permission: "approval",
    });
  });
  afterAll(() => fake.close());

  it("pauses the whole run on a card; approving runs the call once and the run carries on (RN1, RN3)", async () => {
    const before = lookups();
    const { runId, run } = await startPausing();
    const { approvalId } = await pendingCard();
    // While it waits, no other member's turn starts.
    const roundOf = (await pendingCard()).own.metadata?.roomRoundId;
    await new Promise((r) => setTimeout(r, 500));
    const inRound = (await assistantReplies()).filter(
      (m) => m.metadata?.roomRoundId === roundOf,
    );
    expect(inRound.map((m) => m.authorPersonaId)).toEqual([
      ctx.personas.Keeper,
    ]);
    expect(lookups()).toBe(before);

    const decided = await decideRunApproval(ctx.db, ctx.ownerId, {
      runId,
      approvals: [{ approvalId, approved: true }],
    });
    expect(decided.ok).toBe(true);
    const end = await waitForEnd(runId);
    expect(end.roomRun.endReason).toBe("round_limit");
    expect(end.roomRun.pendingToolCallId).toBeNull();
    expect(lookups()).toBe(before + 1);
    // Gardener took its turn after the decision; a second decision is refused.
    const after = (await assistantReplies()).filter(
      (m) => m.metadata?.roomRoundId === roundOf,
    );
    expect(after.map((m) => m.authorPersonaId)).toContain(
      ctx.personas.Gardener,
    );
    const again = await decideRunApproval(ctx.db, ctx.ownerId, {
      runId,
      approvals: [{ approvalId, approved: true }],
    });
    expect(again.ok).toBe(false);
    await run.returnValue;
  });

  it("declining runs nothing, and the run carries on", async () => {
    const before = lookups();
    const { runId, run } = await startPausing();
    const { approvalId } = await pendingCard();
    const decided = await decideRunApproval(ctx.db, ctx.ownerId, {
      runId,
      approvals: [{ approvalId, approved: false }],
    });
    expect(decided.ok).toBe(true);
    const end = await waitForEnd(runId);
    expect(end.roomRun.endReason).toBe("round_limit");
    expect(lookups()).toBe(before);
    await run.returnValue;
  });

  it("past the deadline nothing runs, the card says so, and the run ends expired", async () => {
    const before = lookups();
    const { runId, run } = await startPausing();
    const { approvalId, own } = await pendingCard();
    const sleepId = await waitForSleep(run);
    await getRun(run.runId).wakeUp({ correlationIds: [sleepId] });
    const end = await waitForEnd(runId);
    expect(end.roomRun).toMatchObject({
      endReason: "expired",
      outcomeId: null,
    });
    expect(end.run.status).toBe("failed");
    expect(lookups()).toBe(before);
    const card = (await assistantReplies()).find((m) => m.id === own.id)!;
    expect(JSON.stringify(card.parts)).toContain("Expired, not run");
    const [call] = await ctx.db
      .select()
      .from(toolCalls)
      .where(
        and(
          eq(toolCalls.ownerId, ctx.ownerId),
          eq(toolCalls.approvalId, approvalId),
        ),
      );
    expect(call?.status).toBe("declined");
    // A decision after the deadline is refused.
    const late = await decideRunApproval(ctx.db, ctx.ownerId, {
      runId,
      approvals: [{ approvalId, approved: true }],
    });
    expect(late.ok).toBe(false);
    expect(lookups()).toBe(before);
    await run.returnValue;
  });
});

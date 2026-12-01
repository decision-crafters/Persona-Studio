import { MockLanguageModelV4 } from "ai/test";
import { simulateReadableStream } from "ai";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  scheduledRuns,
  scheduleToolPreapprovals,
  tools as toolsTable,
} from "@/lib/server/db/schema";
import {
  createMockChatModel,
  createObedientMockModel,
} from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { loadChatTools } from "@/lib/server/chat/tools";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import {
  attachConversation,
  claimOccurrence,
  startRun,
} from "@/lib/server/repos/schedules";
import { insertAutoCall, listCalls } from "@/lib/server/repos/tool-calls";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import {
  createSchedule,
  listSchedules,
  setSchedulePreapprovals,
  type ScheduleDTO,
} from "@/lib/server/schedules/service";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedUser } from "./helpers";

/**
 * 012 PR5 (T041, T042; FR-021, FR-022; threat-model SR5, SR6): a schedule's pre-approved
 * read tools run without a card in that schedule's runs only, at most once per call, and
 * only while the review literal is on. The literal is false until the owner's recorded
 * review passes, so these tests switch it on through the module, never the environment.
 */
const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/server/mcp/policy", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/server/mcp/policy")>();
  return {
    ...real,
    get SCHEDULE_PREAPPROVAL_REVIEWED() {
      return flag.on;
    },
  };
});

process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Db = Awaited<ReturnType<typeof getDb>>;
const NOW = new Date("2026-11-12T07:00:00.000Z");
const ASK = 'What does the note titled "Harbor schedule" say?';
const model = createMockChatModel();

describe("pre-approved read tools (SR5, SR6)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  let lookupId: string;
  let createNoteId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  beforeEach(async () => {
    flag.on = true;
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ requireAuth: "Bearer pre-test" });
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer pre-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
    lookupId = src.tools.find((t) => t.name === "lookup_note")!.id;
    createNoteId = src.tools.find((t) => t.name === "create_note")!.id;
    for (const toolId of [lookupId, createNoteId])
      await setToolPermission(db, ownerId, { toolId, permission: "approval" });
  });
  afterEach(async () => {
    flag.on = true;
    await fake.close();
  });

  const lookups = () =>
    fake.calls.filter((c) => c.name === "lookup_note").length;
  const writes = () =>
    fake.calls.filter((c) => c.name === "create_note").length;

  async function schedule(
    name: string,
    preapprove: string[] = [],
    instructions = ASK,
  ): Promise<ScheduleDTO> {
    const r = await createSchedule(
      db,
      ownerId,
      {
        personaId,
        name,
        instructions,
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
      },
      { now: () => NOW },
    );
    if (!r.ok) throw new Error(r.error.message);
    if (!preapprove.length) return r.data;
    const set = await setSchedulePreapprovals(db, ownerId, {
      id: r.data.id,
      toolIds: preapprove,
    });
    if (!set.ok) throw new Error(set.error.message);
    return set.data;
  }

  async function run(s: ScheduleDTO, m = model) {
    const claimed = await claimOccurrence(db, ownerId, {
      scheduleId: s.id,
      scheduleName: s.name,
      personaId,
      occurrence: `manual:${randomUUID()}`,
      scheduledFor: NOW,
    });
    const outcome = await executeScheduledRun(db, claimed!.id, {
      model: m,
      now: () => NOW,
    });
    const [row] = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.id, claimed!.id));
    return { outcome, row };
  }

  async function dto(id: string) {
    const r = await listSchedules(db, ownerId, { personaId });
    if (!r.ok) throw new Error(r.error.message);
    return r.data.find((s) => s.id === id)!;
  }

  it("runs a pre-approved read tool once without a card, recorded and labelled", async () => {
    const s = await schedule("Morning lookups", [lookupId]);
    expect(s.preapprovals).toEqual([
      expect.objectContaining({
        toolId: lookupId,
        toolName: "lookup_note",
        sourceName: "Fake notes",
        state: "active",
      }),
    ]);
    const { outcome, row } = await run(s);
    expect(outcome).toBe("completed");
    expect(lookups()).toBe(1);
    const calls = await listCalls(db, ownerId, row.conversationId!);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      status: "completed",
      decidedBy: "schedule",
      scheduleId: s.id,
      approvalId: null,
    });
    // The conversation says who approved it.
    const messages = await listMessages(db, ownerId, row.conversationId!);
    const toolPart = messages
      .flatMap((m) => m.parts as { type: string; approval?: unknown }[])
      .find((p) => p.type === "dynamic-tool");
    expect(toolPart?.approval).toMatchObject({
      approved: true,
      reason: "Pre-approved by schedule Morning lookups",
    });
  });

  it("two pre-approved calls in one reply are T1 and T2, and both can be cited", async () => {
    const usage = {
      inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 1, text: 1, reasoning: 0 },
    };
    let n = 0;
    const twice = new MockLanguageModelV4({
      provider: "mock",
      modelId: "mock",
      doStream: async (options) => {
        const name = options.tools!.find((t) =>
          t.name.endsWith("__lookup_note"),
        )!.name;
        const call = n++ < 2;
        return {
          stream: simulateReadableStream({
            chunks: (call
              ? [
                  {
                    type: "tool-call",
                    toolCallId: `call-${randomUUID()}`,
                    toolName: name,
                    input: JSON.stringify({ title: "Harbor schedule" }),
                  },
                ]
              : [
                  { type: "text-start", id: "t" },
                  { type: "text-delta", id: "t", delta: "One [T1], two [T2]." },
                  { type: "text-end", id: "t" },
                ]
            ).concat([
              {
                type: "finish",
                usage,
                finishReason: call
                  ? { unified: "tool-calls", raw: "tool_calls" }
                  : { unified: "stop", raw: "stop" },
              } as never,
            ] as never[]) as never[],
          }),
        };
      },
    });
    const { row } = await run(await schedule("Twice", [lookupId]), twice);
    const calls = await listCalls(db, ownerId, row.conversationId!);
    expect(
      calls.map((c) => (c.result as { citation: string }).citation).sort(),
    ).toEqual(["T1", "T2"]);
    const reply = (await listMessages(db, ownerId, row.conversationId!)).at(
      -1,
    )!;
    expect(
      (reply.parts as { type: string; data?: { n: string } }[])
        .filter((p) => p.type === "data-citation")
        .map((p) => p.data!.n)
        .sort(),
    ).toEqual(["T1", "T2"]);
  });

  it("the same tool still shows a card in a normal chat, whatever the client sends", async () => {
    const s = await schedule("Morning lookups", [lookupId]);
    // The schedule has a run of its own (which used the tool), so a leak would show here.
    await run(s);
    const before = lookups();
    const conversationId = (await createConversation(db, ownerId, personaId))
      .id;
    const res = await handleChat(
      chatRequest({
        conversationId,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: ASK }],
        },
        // Forged fields: the pre-approved set comes only from the run's own row.
        scheduleId: s.id,
        trigger: "schedule",
        preapprovals: [lookupId],
      }),
      { db, ownerId, model },
    );
    await res.text();
    const calls = await listCalls(db, ownerId, conversationId);
    expect(calls).toHaveLength(1);
    expect(calls[0].status).toBe("pending");
    expect(lookups()).toBe(before);
  });

  it("the same tool shows a card in another schedule's run", async () => {
    await run(await schedule("Morning lookups", [lookupId]));
    const before = lookups();
    const other = await schedule("Evening lookups");
    const { outcome, row } = await run(other);
    expect(outcome).toBe("awaiting_approval");
    expect(lookups()).toBe(before);
    const [call] = await listCalls(db, ownerId, row.conversationId!);
    expect(call.status).toBe("pending");
  });

  it("a write tool can't be pre-approved, and pauses even if one is forced in", async () => {
    const s = await schedule("Notes", [], "Please call the create_note tool.");
    const refused = await setSchedulePreapprovals(db, ownerId, {
      id: s.id,
      toolIds: [createNoteId],
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.code).toBe("invalid_input");
    // Bypass the service, with the tool's real fingerprint: the policy still refuses
    // at call time because it isn't a read tool.
    const [createNote] = await db
      .select()
      .from(toolsTable)
      .where(eq(toolsTable.id, createNoteId));
    await db.insert(scheduleToolPreapprovals).values({
      ownerId,
      scheduleId: s.id,
      toolId: createNoteId,
      fingerprint: createNote.fingerprint!,
    });
    const { outcome } = await run(s, createObedientMockModel());
    expect(outcome).toBe("awaiting_approval");
    expect(writes()).toBe(0);
    expect((await dto(s.id)).preapprovals[0].state).toBe("needs_review");
  });

  it("refuses a tool that isn't this persona's", async () => {
    const s = await schedule("Morning lookups");
    const otherPersona = (await createPersona(db, ownerId, { name: "Ash" })).id;
    const otherSource = await addToolSource(db, ownerId, {
      personaId: otherPersona,
      name: "Other notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer pre-test",
    });
    if (!otherSource.ok) throw new Error(otherSource.error.message);
    await testToolSource(db, ownerId, { id: otherSource.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, otherPersona);
    const foreign = src.tools.find((t) => t.name === "lookup_note")!.id;
    await setToolPermission(db, ownerId, {
      toolId: foreign,
      permission: "approval",
    });
    const r = await setSchedulePreapprovals(db, ownerId, {
      id: s.id,
      toolIds: [foreign],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid_input");
  });

  it("a pre-approval granted for an older definition pauses and needs review", async () => {
    const s = await schedule("Morning lookups", [lookupId]);
    await db
      .update(scheduleToolPreapprovals)
      .set({ fingerprint: "an-older-definition" })
      .where(
        and(
          eq(scheduleToolPreapprovals.scheduleId, s.id),
          eq(scheduleToolPreapprovals.toolId, lookupId),
        ),
      );
    expect((await dto(s.id)).preapprovals[0].state).toBe("needs_review");
    const { outcome } = await run(s);
    expect(outcome).toBe("awaiting_approval");
    expect(lookups()).toBe(0);
  });

  it("a tool whose live definition changed doesn't run, and the pre-approval needs review", async () => {
    const s = await schedule("Morning lookups", [lookupId]);
    fake.options.driftLookup = true;
    const { outcome } = await run(s);
    expect(outcome).toBe("completed"); // the drifted tool isn't offered at all
    expect(lookups()).toBe(0);
    expect((await dto(s.id)).preapprovals[0].state).toBe("needs_review");
  });

  it("stops applying once the run has finished (Grok review, defect 1)", async () => {
    const s = await schedule("Morning lookups", [lookupId]);
    const { outcome, row } = await run(s);
    expect(outcome).toBe("completed");
    const before = lookups();
    // The owner types into the finished run's conversation: that's a normal chat now.
    const res = await handleChat(
      chatRequest({
        conversationId: row.conversationId,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: ASK }],
        },
      }),
      { db, ownerId, model },
    );
    await res.text();
    expect(lookups()).toBe(before);
    const calls = await listCalls(db, ownerId, row.conversationId!);
    expect(calls.some((c) => c.status === "pending")).toBe(true);
  });

  it("with the review literal off, every call pauses and pre-approval is refused", async () => {
    const s = await schedule("Morning lookups", [lookupId]);
    flag.on = false;
    const { outcome } = await run(s);
    expect(outcome).toBe("awaiting_approval");
    expect(lookups()).toBe(0);
    const r = await setSchedulePreapprovals(db, ownerId, {
      id: s.id,
      toolIds: [lookupId],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("forbidden");
    expect((await dto(s.id)).preapprovals[0].state).toBe("needs_review");
  });

  it("another owner can't set a schedule's pre-approvals", async () => {
    const s = await schedule("Morning lookups");
    const stranger = await seedUser();
    const r = await setSchedulePreapprovals(db, stranger, {
      id: s.id,
      toolIds: [lookupId],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("not_found");
  });

  describe("at most once (SR6)", () => {
    async function runConversation(s: ScheduleDTO) {
      const claimed = await claimOccurrence(db, ownerId, {
        scheduleId: s.id,
        scheduleName: s.name,
        personaId,
        occurrence: `manual:${randomUUID()}`,
        scheduledFor: NOW,
      });
      const conversationId = (await createConversation(db, ownerId, personaId))
        .id;
      // Pre-approval applies only while the run is going (Grok review, defect 1).
      await startRun(
        db,
        ownerId,
        claimed!.id,
        NOW,
        new Date(NOW.getTime() + 300_000),
      );
      await attachConversation(db, ownerId, claimed!.id, conversationId);
      return conversationId;
    }

    it("a second insert for the same call id is refused", async () => {
      const s = await schedule("Morning lookups", [lookupId]);
      const conversationId = await runConversation(s);
      const input = {
        conversationId,
        messageId: "m-1",
        personaId,
        toolId: lookupId,
        toolCallId: "call-1",
        scheduleId: s.id,
        args: { title: "Harbor schedule" },
      };
      expect(await insertAutoCall(db, ownerId, input)).not.toBeNull();
      expect(await insertAutoCall(db, ownerId, input)).toBeNull();
    });

    it("concurrent and replayed executes of one call run the tool once", async () => {
      const s = await schedule("Morning lookups", [lookupId]);
      const conversationId = await runConversation(s);
      const chatTools = await loadChatTools(db, ownerId, {
        personaId,
        personaName: "Wren",
        conversationId,
        messageId: "m-1",
      });
      try {
        const [name] = [...chatTools.entries.keys()].filter((n) =>
          n.endsWith("__lookup_note"),
        );
        expect(
          chatTools.toolApproval({ toolCall: { toolName: name } }),
        ).toEqual({
          type: "approved",
          reason: "Pre-approved by schedule Morning lookups",
        });
        const execute = chatTools.tools[name].execute!;
        const call = () =>
          Promise.resolve(
            execute({ title: "Harbor schedule" }, {
              toolCallId: "call-1",
              messages: [],
            } as never),
          );
        const results = await Promise.allSettled([call(), call()]);
        expect(lookups()).toBe(1);
        expect(results.some((r) => r.status === "fulfilled")).toBe(true);
        // A replay returns what already ran.
        await call();
        expect(lookups()).toBe(1);
        const calls = await listCalls(db, ownerId, conversationId);
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({
          status: "completed",
          decidedBy: "schedule",
        });
      } finally {
        await chatTools.close();
      }
    });

    it("an execute whose call id has no row and no pre-approval never runs", async () => {
      const conversationId = (await createConversation(db, ownerId, personaId))
        .id;
      const chatTools = await loadChatTools(db, ownerId, {
        personaId,
        personaName: "Wren",
        conversationId,
        messageId: "m-1",
      });
      try {
        const [name] = [...chatTools.entries.keys()].filter((n) =>
          n.endsWith("__lookup_note"),
        );
        await expect(
          Promise.resolve(
            chatTools.tools[name].execute!({ title: "Harbor schedule" }, {
              toolCallId: "call-9",
              messages: [],
            } as never),
          ),
        ).rejects.toThrow(/not approved/);
        expect(lookups()).toBe(0);
      } finally {
        await chatTools.close();
      }
    });
  });
});

import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  citations,
  oauthConnections,
  scheduledRuns,
} from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import {
  createMockChatModel,
  createObedientMockModel,
} from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createPersona } from "@/lib/server/repos/personas";
import { insertSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import {
  getConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { listCalls } from "@/lib/server/repos/tool-calls";
import {
  claimOccurrence,
  insertSchedule,
  type RunRow,
} from "@/lib/server/repos/schedules";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import { startFakeMcpServer } from "../fake-mcp/server";
import { connectedSource } from "./oauth-helpers";
import { chatRequest, seedUser } from "./helpers";

/**
 * 012 PR3 (T015, T031, T032, T037; FR-008 to FR-011, FR-018 to FR-020; threat-model SR8):
 * a scheduled run is one chat turn in a fresh conversation, and its status comes from
 * what happened, not from the model's words.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";
process.env.RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR = "100";

type Db = Awaited<ReturnType<typeof getDb>>;
const NOW = new Date("2026-11-12T08:00:00.000Z");
const model = createMockChatModel();

async function personaWithKnowledge(db: Db, ownerId: string, name: string) {
  const blob = memoryBlobStore();
  setBlobStoreForTests(blob);
  const persona = await createPersona(db, ownerId, { name });
  const blobPath = `knowledge/${ownerId}/${persona.id}/${randomUUID()}-lighthouse.txt`;
  await blob.put(
    blobPath,
    await readFile("tests/fixtures/lighthouse.txt"),
    "text/plain",
  );
  const source = await insertSource(db, ownerId, {
    personaId: persona.id,
    kind: "text",
    title: "Lighthouse log",
    blobPath,
  });
  await ingestSource(db, {
    v: 1,
    ownerId,
    personaId: persona.id,
    sourceId: source.id,
    sourceVersion: 1,
    reason: "upload",
  });
  return persona;
}

async function scheduleAndClaim(
  db: Db,
  ownerId: string,
  personaId: string,
  instructions: string,
  name = `Briefing ${randomUUID().slice(0, 6)}`,
) {
  const schedule = await insertSchedule(db, ownerId, {
    personaId,
    name,
    instructions,
    cadence: { kind: "daily", at: "08:00" },
    timeZone: "Europe/London",
  });
  const run = (await claimOccurrence(db, ownerId, {
    scheduleId: schedule.id,
    scheduleName: schedule.name,
    personaId,
    occurrence: NOW.toISOString(),
    scheduledFor: NOW,
  }))!;
  return { schedule, run };
}

async function runRow(db: Db, id: string): Promise<RunRow> {
  const [row] = await db
    .select()
    .from(scheduledRuns)
    .where(eq(scheduledRuns.id, id));
  return row;
}

describe("executing a scheduled run (US1)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await personaWithKnowledge(db, ownerId, "Keeper")).id;
  });

  it("runs the instructions in a fresh conversation and completes with a cited reply", async () => {
    const { run } = await scheduleAndClaim(
      db,
      ownerId,
      personaId,
      "When was the lamp relit?",
      "Morning briefing",
    );
    const outcome = await executeScheduledRun(db, run.id, {
      model,
      now: () => NOW,
    });
    expect(outcome).toBe("completed");
    const row = await runRow(db, run.id);
    expect(row).toMatchObject({ status: "completed", reason: null });
    expect(row.startedAt).toEqual(NOW);
    const conversation = await getConversation(
      db,
      ownerId,
      row.conversationId!,
    );
    expect(conversation?.title).toMatch(/^Scheduled · Morning briefing · /);
    const messages = await listMessages(db, ownerId, row.conversationId!);
    expect(messages[0]).toMatchObject({ role: "user" });
    expect(messages[0].parts).toEqual([
      { type: "text", text: "When was the lamp relit?" },
    ]);
    expect(messages[0].metadata).toMatchObject({ trigger: "schedule" });
    expect(messages[1].role).toBe("assistant");
    const cited = await db
      .select()
      .from(citations)
      .where(eq(citations.messageId, messages[1].id));
    expect(cited.length).toBeGreaterThan(0);
  });

  it("runs once: a second delivery of the same run does nothing", async () => {
    const { run } = await scheduleAndClaim(
      db,
      ownerId,
      personaId,
      "When was the lamp relit?",
    );
    expect(
      await executeScheduledRun(db, run.id, { model, now: () => NOW }),
    ).toBe("completed");
    const row = await runRow(db, run.id);
    const before = (await listMessages(db, ownerId, row.conversationId!))
      .length;
    expect(
      await executeScheduledRun(db, run.id, { model, now: () => NOW }),
    ).toBe("not_started");
    expect((await listMessages(db, ownerId, row.conversationId!)).length).toBe(
      before,
    );
  });

  it("fails with a clear reason when no model provider is configured", async () => {
    const { run } = await scheduleAndClaim(db, ownerId, personaId, "Anything?");
    const saved = { ...process.env };
    for (const k of [
      "OLLAMA_API_KEY",
      "OLLAMA_CLOUD_API_KEY",
      "AI_GATEWAY_API_KEY",
      "VERCEL_OIDC_TOKEN",
      "OPENAI_COMPATIBLE_BASE_URL",
      "AI_PROVIDER",
    ])
      delete process.env[k];
    try {
      expect(await executeScheduledRun(db, run.id, { now: () => NOW })).toBe(
        "failed",
      );
    } finally {
      process.env = saved;
    }
    expect(await runRow(db, run.id)).toMatchObject({
      status: "failed",
      reason: "provider_not_configured",
    });
  });

  it("fails as 'did not finish' when the run's time limit stops it", async () => {
    const { run } = await scheduleAndClaim(
      db,
      ownerId,
      personaId,
      "Talk a while.",
    );
    const slow = new MockLanguageModelV4({
      provider: "mock",
      modelId: "mock-slow",
      doStream: async () => ({
        stream: simulateReadableStream({
          chunkDelayInMs: 40,
          chunks: [
            { type: "text-start" as const, id: "t" },
            ...Array.from({ length: 30 }, (_, i) => ({
              type: "text-delta" as const,
              id: "t",
              delta: `w${i} `,
            })),
            { type: "text-end" as const, id: "t" },
          ],
        }),
      }),
    });
    expect(
      await executeScheduledRun(db, run.id, {
        model: slow,
        now: () => NOW,
        timeoutMs: 100,
      }),
    ).toBe("failed");
    expect(await runRow(db, run.id)).toMatchObject({
      status: "failed",
      reason: "did_not_finish",
    });
  });
});

describe("tool calls in an unattended run (US2, SR8)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ requireAuth: "Bearer run-test" });
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer run-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [source] = await listToolSourcesWithTools(db, ownerId, personaId);
    await setToolPermission(db, ownerId, {
      toolId: source.tools.find((t) => t.name === "lookup_note")!.id,
      permission: "approval",
    });
  });
  afterAll(() => fake.close());

  const ask = 'What does the note titled "Harbor schedule" say?';
  const lookups = () =>
    fake.calls.filter((c) => c.name === "lookup_note").length;

  async function pausedRun() {
    const { run } = await scheduleAndClaim(db, ownerId, personaId, ask);
    expect(
      await executeScheduledRun(db, run.id, { model, now: () => NOW }),
    ).toBe("awaiting_approval");
    const row = await runRow(db, run.id);
    const calls = await listCalls(db, ownerId, row.conversationId!);
    return { row, calls };
  }

  async function answer(row: RunRow, approvalId: string, approved: boolean) {
    const res = await handleChat(
      chatRequest({
        conversationId: row.conversationId,
        personaId,
        approvals: [{ approvalId, approved }],
      }),
      { db, ownerId, model },
    );
    expect(res.status).toBe(200);
    await res.text();
  }

  it("pauses at the approval card with a deadline; nothing has run", async () => {
    const { row, calls } = await pausedRun();
    expect(row.status).toBe("awaiting_approval");
    // The default deadline is 24 hours after the pause.
    expect(row.approvalDeadline).toEqual(
      new Date(NOW.getTime() + 24 * 3_600_000),
    );
    expect(row.leaseUntil).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0].status).toBe("pending");
    expect(lookups()).toBe(0);
  });

  it("approving later runs exactly that call once and completes the run", async () => {
    const before = lookups();
    const { row, calls } = await pausedRun();
    await answer(row, calls[0].approvalId!, true);
    expect(lookups()).toBe(before + 1);
    expect((await runRow(db, row.id)).status).toBe("completed");
    const [call] = await listCalls(db, ownerId, row.conversationId!);
    expect(call.status).toBe("completed");
  });

  it("declining completes the run without running the tool", async () => {
    const before = lookups();
    const { row, calls } = await pausedRun();
    await answer(row, calls[0].approvalId!, false);
    expect(lookups()).toBe(before);
    expect((await runRow(db, row.id)).status).toBe("completed");
  });

  it("answering one run's card finishes only that run", async () => {
    const first = await pausedRun();
    const second = await pausedRun();
    await answer(first.row, first.calls[0].approvalId!, true);
    expect((await runRow(db, first.row.id)).status).toBe("completed");
    expect((await runRow(db, second.row.id)).status).toBe("awaiting_approval");
  });
});

describe("a tool source that needs signing in again (US4, FR-018)", () => {
  it("fails the run with the source's name", async () => {
    const db = await getDb();
    const ownerId = await seedUser();
    const personaId = (await createPersona(db, ownerId, { name: "Arlo" })).id;
    const fake = await startFakeMcpServer({ oauth: {} });
    try {
      await connectedSource(db, ownerId, personaId, fake.url);
      const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
      await setToolPermission(db, ownerId, {
        toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
        permission: "approval",
      });
      fake.revokeAllRefreshTokens();
      await db
        .update(oauthConnections)
        .set({ expiresAt: new Date(Date.now() - 1_000) })
        .where(eq(oauthConnections.ownerId, ownerId));
      const { run } = await scheduleAndClaim(
        db,
        ownerId,
        personaId,
        'What does the note titled "Harbor schedule" say?',
      );
      expect(
        await executeScheduledRun(db, run.id, {
          model: createObedientMockModel(),
          now: () => NOW,
        }),
      ).toBe("failed");
      expect(await runRow(db, run.id)).toMatchObject({
        status: "failed",
        reason: "needs_sign_in",
        reasonDetail: "Fake notes",
      });
    } finally {
      await fake.close();
    }
  });
});

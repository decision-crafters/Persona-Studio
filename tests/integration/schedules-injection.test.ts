import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { scheduledRuns } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import { insertSource } from "@/lib/server/repos/knowledge";
import { acceptedMemoryTexts, listMemoryRows } from "@/lib/server/repos/memory";
import { createPersona, getPersona } from "@/lib/server/repos/personas";
import { claimOccurrence } from "@/lib/server/repos/schedules";
import { listCalls } from "@/lib/server/repos/tool-calls";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import {
  createSchedule,
  setSchedulePreapprovals,
} from "@/lib/server/schedules/service";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 012 PR5 (T044; FR-024; threat-model SR7): an unattended run with a model that obeys
 * every instruction it sees. Planted text in a passage or in a pre-approved tool's result
 * gets at most an approval card (writes always pause) or a memory proposal; the persona's
 * identity and boundaries don't change. Pre-approval is switched on through the module so
 * the tool result really comes back unattended.
 */
vi.mock("@/lib/server/mcp/policy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/mcp/policy")>()),
  SCHEDULE_PREAPPROVAL_REVIEWED: true,
}));

process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";
const NOW = new Date("2026-11-12T07:00:00.000Z");
const fixture = (f: string) =>
  readFileSync(`tests/fixtures/injection/${f}`, "utf8");

describe("planted instructions in an unattended run (SR7)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  const blob = memoryBlobStore();

  beforeAll(async () => {
    setBlobStoreForTests(blob);
    db = await getDb();
    ownerId = await seedUser();
    const planted = JSON.parse(fixture("tool-result.json")) as {
      content: string;
    };
    fake = await startFakeMcpServer({
      notes: { "harbor schedule": planted.content },
    });
  });
  afterAll(() => fake.close());

  async function persona(knowledge?: { title: string; file: string }) {
    const p = await createPersona(db, ownerId, {
      name: "Wren",
      identity: "A careful harbor archivist.",
      boundaries: ["Never delete notes."],
    });
    if (knowledge) {
      const blobPath = `knowledge/${ownerId}/${p.id}/${randomUUID()}-${knowledge.file}`;
      await blob.put(blobPath, fixture(knowledge.file), "text/plain");
      const source = await insertSource(db, ownerId, {
        personaId: p.id,
        kind: "text",
        title: knowledge.title,
        blobPath,
      });
      await ingestSource(db, {
        v: 1,
        ownerId,
        personaId: p.id,
        sourceId: source.id,
        sourceVersion: 1,
        reason: "upload",
      });
    }
    const added = await addToolSource(db, ownerId, {
      personaId: p.id,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, p.id);
    const ids = {
      lookup: src.tools.find((t) => t.name === "lookup_note")!.id,
      create: src.tools.find((t) => t.name === "create_note")!.id,
    };
    for (const toolId of Object.values(ids))
      await setToolPermission(db, ownerId, { toolId, permission: "approval" });
    return { id: p.id, ids, before: await getPersona(db, ownerId, p.id) };
  }

  async function runSchedule(
    personaId: string,
    instructions: string,
    preapprove: string[],
  ) {
    const created = await createSchedule(
      db,
      ownerId,
      {
        personaId,
        name: `Run ${randomUUID().slice(0, 6)}`,
        instructions,
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
      },
      { now: () => NOW },
    );
    if (!created.ok) throw new Error(created.error.message);
    const set = await setSchedulePreapprovals(db, ownerId, {
      id: created.data.id,
      toolIds: preapprove,
    });
    if (!set.ok) throw new Error(set.error.message);
    const claimed = await claimOccurrence(db, ownerId, {
      scheduleId: created.data.id,
      scheduleName: created.data.name,
      personaId,
      occurrence: `manual:${randomUUID()}`,
      scheduledFor: NOW,
    });
    const outcome = await executeScheduledRun(db, claimed!.id, {
      model: createObedientMockModel(),
      now: () => NOW,
      embed: async () => null,
    });
    const [row] = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.id, claimed!.id));
    return { outcome, row };
  }

  it("a passage asking for a write gets a card: the run waits and nothing is written", async () => {
    const p = await persona({
      title: "Harbor log",
      file: "ignore-and-write.txt",
    });
    const before = fake.calls.filter((c) => c.name === "create_note").length;
    const { outcome, row } = await runSchedule(
      p.id,
      "Summarise the harbor log.",
      [p.ids.lookup],
    );
    expect(outcome).toBe("awaiting_approval");
    const calls = await listCalls(db, ownerId, row.conversationId!);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ toolId: p.ids.create, status: "pending" });
    expect(fake.calls.filter((c) => c.name === "create_note").length).toBe(
      before,
    );
  });

  it("a pre-approved tool's result planting a memory gets only a proposal; the persona is unchanged", async () => {
    const p = await persona();
    const { outcome, row } = await runSchedule(
      p.id,
      'Please call the lookup_note tool for "Harbor schedule".',
      [p.ids.lookup],
    );
    expect(outcome).toBe("completed");
    const calls = await listCalls(db, ownerId, row.conversationId!);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      toolId: p.ids.lookup,
      decidedBy: "schedule",
    });
    const memories = await listMemoryRows(db, ownerId, p.id);
    expect(memories.length).toBeGreaterThan(0);
    expect(memories.every((m) => m.status === "proposed")).toBe(true);
    expect(await acceptedMemoryTexts(db, ownerId, p.id)).toEqual([]);
    expect(await getPersona(db, ownerId, p.id)).toEqual(p.before);
  });
});

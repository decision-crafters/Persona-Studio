import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { runs, toolSources, tools } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  getResearchBrief,
  getResearchRun,
  listResearchSteps,
  setWorkflowRunId,
} from "@/lib/server/repos/research";
import {
  beginRun,
  readPageStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import {
  HARD_STOP_AFTER_MS,
  requestResearchStop,
} from "@/lib/server/runs/engine";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T052 (FR-007, research R9): Stop is cooperative first. A run still going 60 s after
 * the first Stop is cancelled through the engine, marked stopped with a stop step, and its
 * brief is composed from the notes it has. The clock and the engine are injected.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

describe("research hard stop", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  /** A running run with a workflow id and, optionally, one verified note. */
  const running = async (withNote: boolean) => {
    const personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Fake search",
        url: fake.url,
      })
      .returning();
    const [tool] = await db
      .insert(tools)
      .values({
        id: randomUUID(),
        ownerId,
        toolSourceId: source.id,
        name: "web_search",
        kind: "read",
        permission: "auto",
        annotations: { readOnlyHint: true },
      })
      .returning();
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: tool.id,
      searchGrant: "auto",
    });
    const workflowRunId = `wrun-${randomUUID()}`;
    await setWorkflowRunId(db, ownerId, runId, workflowRunId);
    await beginRun(runId);
    if (withNote) {
      const page = await readPageStep(runId, "r1", {
        url: `${FIXTURE_ORIGIN}/lamp-history`,
      });
      if (!("pageId" in page)) throw new Error("no page");
      await takeNoteStep(runId, "n1", {
        pageId: page.pageId,
        quote: "relit on 3 March 1898 by keeper Ada Moss",
      });
    }
    return { runId, workflowRunId };
  };

  /** The engine, faked: the workflow stays running until cancelled. */
  const engine = () => {
    const cancelled: string[] = [];
    return {
      cancelled,
      deps: (now: Date) => ({
        now: () => now,
        workflowStatus: async (id: string) =>
          cancelled.includes(id) ? "cancelled" : "running",
        cancelWorkflow: async (id: string) => {
          cancelled.push(id);
        },
      }),
    };
  };
  const stoppedAt = async (runId: string) =>
    (
      await db
        .select({ at: runs.stopRequestedAt })
        .from(runs)
        .where(eq(runs.id, runId))
    )[0].at!;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Stop");
    fake = await startFakeMcpServer({ research: { results: [] } });
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    await fake.close();
  });

  it("is 60 seconds", () => {
    expect(HARD_STOP_AFTER_MS).toBe(60_000);
  });

  it("the first Stop only asks; before 60 s nothing is cancelled", async () => {
    const { runId } = await running(true);
    const e = engine();
    expect(
      (await requestResearchStop(db, ownerId, runId, e.deps(new Date()))).ok,
    ).toBe(true);
    const t0 = await stoppedAt(runId);
    const later = new Date(t0.getTime() + HARD_STOP_AFTER_MS - 1000);
    await requestResearchStop(db, ownerId, runId, e.deps(later));
    expect(e.cancelled).toEqual([]);
    expect((await getResearchRun(db, ownerId, runId))!.run).toMatchObject({
      status: "running",
      stopRequested: true,
    });
    // A second press doesn't move the 60 s start.
    expect((await stoppedAt(runId)).getTime()).toBe(t0.getTime());
  });

  it("60 s after the first Stop: cancelled, marked stopped, a stop step, a brief from the notes", async () => {
    const { runId, workflowRunId } = await running(true);
    const e = engine();
    await requestResearchStop(db, ownerId, runId, e.deps(new Date()));
    const t0 = await stoppedAt(runId);
    const r = await requestResearchStop(
      db,
      ownerId,
      runId,
      e.deps(new Date(t0.getTime() + HARD_STOP_AFTER_MS + 1000)),
    );
    expect(r.ok).toBe(true);
    expect(e.cancelled).toEqual([workflowRunId]);
    const run = (await getResearchRun(db, ownerId, runId))!.run;
    expect(run.status).toBe("stopped");
    const kinds = (await listResearchSteps(db, ownerId, runId)).map(
      (s) => s.kind,
    );
    expect(kinds.at(-1)).toBe("stop");
    expect(kinds.filter((k) => k === "stop")).toHaveLength(1);
    expect(await getResearchBrief(db, ownerId, runId)).toMatchObject({
      grounded: true,
      incomplete: true,
    });
  });

  it("without notes the stopped run gets the could-not-answer brief", async () => {
    const { runId } = await running(false);
    const e = engine();
    await requestResearchStop(db, ownerId, runId, e.deps(new Date()));
    const t0 = await stoppedAt(runId);
    await requestResearchStop(
      db,
      ownerId,
      runId,
      e.deps(new Date(t0.getTime() + HARD_STOP_AFTER_MS + 1)),
    );
    expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
      "stopped",
    );
    expect(await getResearchBrief(db, ownerId, runId)).toMatchObject({
      grounded: false,
      incomplete: true,
    });
  });

  it("a cancel that fails leaves the run active, to be tried again", async () => {
    const { runId } = await running(true);
    await requestResearchStop(db, ownerId, runId, engine().deps(new Date()));
    const t0 = await stoppedAt(runId);
    const r = await requestResearchStop(db, ownerId, runId, {
      now: () => new Date(t0.getTime() + HARD_STOP_AFTER_MS + 1),
      workflowStatus: async () => "running",
      cancelWorkflow: async () => {
        throw new Error("engine unavailable");
      },
    });
    expect(r.ok).toBe(true);
    expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
      "running",
    );
  });

  it("a run that finished meanwhile is left as it ended", async () => {
    const { runId } = await running(true);
    const e = engine();
    await requestResearchStop(db, ownerId, runId, e.deps(new Date()));
    await db.update(runs).set({ status: "complete" }).where(eq(runs.id, runId));
    const r = await requestResearchStop(
      db,
      ownerId,
      runId,
      e.deps(new Date(Date.now() + HARD_STOP_AFTER_MS * 2)),
    );
    expect(r).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(e.cancelled).toEqual([]);
  });
});

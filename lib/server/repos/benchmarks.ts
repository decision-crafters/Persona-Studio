import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { benchmarkResults, benchmarkRuns, runs } from "../db/schema";

/** 017 data-model.md: owner-scoped benchmark runs and their per-check results. */

export async function createBenchmarkRun(
  db: Db,
  ownerId: string,
  input: { modelId: string; suiteVersion: number },
): Promise<{ runId: string }> {
  const runId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(runs).values({
      id: runId,
      ownerId,
      personaId: null,
      kind: "benchmark",
      status: "queued",
    });
    await tx.insert(benchmarkRuns).values({
      runId,
      ownerId,
      modelId: input.modelId,
      suiteVersion: input.suiteVersion,
    });
  });
  return { runId };
}

/** The owner's active (queued or running) benchmark, if any. */
export async function activeBenchmark(db: Db, ownerId: string) {
  const [row] = await db
    .select({ runId: runs.id, modelId: benchmarkRuns.modelId })
    .from(runs)
    .innerJoin(benchmarkRuns, eq(benchmarkRuns.runId, runs.id))
    .where(
      and(eq(benchmarkRuns.ownerId, ownerId), eq(benchmarkRuns.active, true)),
    )
    .limit(1);
  return row;
}

/** A run by id for the engine's steps, which carry only the id (R1). */
export async function getBenchmarkRunById(db: Db, runId: string) {
  const [row] = await db
    .select({ run: runs, bench: benchmarkRuns })
    .from(runs)
    .innerJoin(benchmarkRuns, eq(benchmarkRuns.runId, runs.id))
    .where(and(eq(runs.id, runId), eq(runs.kind, "benchmark")));
  return row;
}

export async function listResults(db: Db, runId: string) {
  return db
    .select()
    .from(benchmarkResults)
    .where(eq(benchmarkResults.runId, runId));
}

/** Stores one check's result once; a replayed step finds the stored row (R1). */
export async function recordResult(
  db: Db,
  ownerId: string,
  runId: string,
  r: {
    checkId: string;
    status: "pass" | "fail" | "error";
    ms: number;
    reason: string;
    excerpt: string;
    calls: number;
  },
) {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(benchmarkResults)
      .values({ id: randomUUID(), runId, ownerId, ...r })
      .onConflictDoNothing({
        target: [benchmarkResults.runId, benchmarkResults.checkId],
      })
      .returning({ id: benchmarkResults.id });
    if (inserted.length)
      await tx
        .update(benchmarkRuns)
        .set({ callsUsed: sql`${benchmarkRuns.callsUsed} + ${r.calls}` })
        .where(eq(benchmarkRuns.runId, runId));
  });
}

export async function setBenchmarkStatus(
  db: Db,
  runId: string,
  status: "running" | "complete" | "failed",
  error?: string,
) {
  const now = new Date();
  await db
    .update(runs)
    .set(
      status === "running"
        ? { status, startedAt: now }
        : { status, finishedAt: now, ...(error ? { error } : {}) },
    )
    .where(eq(runs.id, runId));
  if (status !== "running")
    await db
      .update(benchmarkRuns)
      .set({ active: false })
      .where(eq(benchmarkRuns.runId, runId));
}

/** Completed runs of this owner within a suite version, newest first. */
export async function completedRuns(
  db: Db,
  ownerId: string,
  suiteVersion: number,
) {
  return db
    .select({
      runId: runs.id,
      modelId: benchmarkRuns.modelId,
      finishedAt: runs.finishedAt,
      callsUsed: benchmarkRuns.callsUsed,
    })
    .from(runs)
    .innerJoin(benchmarkRuns, eq(benchmarkRuns.runId, runs.id))
    .where(
      and(
        eq(runs.ownerId, ownerId),
        eq(runs.kind, "benchmark"),
        eq(runs.status, "complete"),
        eq(benchmarkRuns.suiteVersion, suiteVersion),
      ),
    )
    .orderBy(desc(runs.finishedAt));
}

export async function resultsForRuns(
  db: Db,
  ownerId: string,
  runIds: string[],
) {
  if (!runIds.length) return [];
  return db
    .select()
    .from(benchmarkResults)
    .where(
      and(
        eq(benchmarkResults.ownerId, ownerId),
        inArray(benchmarkResults.runId, runIds),
      ),
    );
}

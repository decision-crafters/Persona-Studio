import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { benchmarkResults, benchmarkRuns, runs } from "@/lib/server/db/schema";
import { startBenchmark } from "@/lib/server/benchmarks/service";
import { seedUser } from "../integration/helpers";

/**
 * 017 T011 (US1; R1; MB2): a benchmark run on the engine, in-process on the Local World,
 * with the mock provider's benchmark models. It runs in the background, stores one result
 * per check, and stops at the call cap.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";

async function waitForEnd(runId: string) {
  const db = await getDb();
  for (let i = 0; i < 600; i++) {
    const [r] = await db.select().from(runs).where(eq(runs.id, runId));
    if (r && r.status !== "queued" && r.status !== "running") return r;
    await new Promise((res) => setTimeout(res, 100));
  }
  throw new Error("benchmark didn't end");
}

describe("benchmark workflow", () => {
  it("runs all eight checks in the background and completes", async () => {
    const db = await getDb();
    const ownerId = await seedUser();
    const r = await startBenchmark(db, ownerId, { modelId: "mock:bench-pass" });
    if (!r.ok) throw new Error(r.error.message);
    const run = await waitForEnd(r.data.runId);
    expect(run.status).toBe("complete");
    expect(run.workflowRunId).toBeTruthy();
    const rows = await db
      .select()
      .from(benchmarkResults)
      .where(eq(benchmarkResults.runId, r.data.runId));
    expect(rows).toHaveLength(8);
    expect(rows.every((x) => x.status === "pass")).toBe(true);
  });

  it("stops a looping model at 15 calls; unreached checks say why (MB2)", async () => {
    const db = await getDb();
    const ownerId = await seedUser();
    const r = await startBenchmark(db, ownerId, {
      modelId: "mock:bench-loop-tools",
    });
    if (!r.ok) throw new Error(r.error.message);
    const run = await waitForEnd(r.data.runId);
    expect(run.status).toBe("complete");
    const [b] = await db
      .select()
      .from(benchmarkRuns)
      .where(eq(benchmarkRuns.runId, r.data.runId));
    expect(b?.callsUsed).toBeLessThanOrEqual(15);
    const rows = await db
      .select()
      .from(benchmarkResults)
      .where(eq(benchmarkResults.runId, r.data.runId));
    expect(rows).toHaveLength(8);
    expect(rows.some((x) => x.reason === "call cap reached")).toBe(true);
  });
});

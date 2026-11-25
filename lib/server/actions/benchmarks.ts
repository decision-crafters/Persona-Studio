"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as core from "../benchmarks/service";

/** 017 (contracts/server-actions.md): thin, owner-only actions for model benchmarks. */
export async function startBenchmark(input: { modelId: string }) {
  return withOwner(async (o) =>
    core.startBenchmark(await getDb(), o.ownerId, input),
  );
}

export async function getBenchmarkComparison() {
  return withOwner(async (o) =>
    core.getBenchmarkComparison(await getDb(), o.ownerId),
  );
}

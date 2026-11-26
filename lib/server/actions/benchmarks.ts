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

export async function listBenchmarkRuns(input: {
  modelId?: string;
  before?: string;
}) {
  return withOwner(async (o) =>
    core.listBenchmarkRuns(await getDb(), o.ownerId, input),
  );
}

export async function getBenchmarkRun(input: { runId: string }) {
  return withOwner(async (o) =>
    core.getBenchmarkRun(await getDb(), o.ownerId, input),
  );
}

export async function deleteBenchmarkRun(input: {
  runId: string;
  confirm: true;
}) {
  return withOwner(async (o) =>
    core.deleteBenchmarkRun(await getDb(), o.ownerId, input),
  );
}

export async function makeDefaultFromBenchmark(input: {
  runId: string;
  confirm?: true;
}) {
  return withOwner(async (o) =>
    core.makeDefaultFromBenchmark(await getDb(), o.ownerId, input),
  );
}

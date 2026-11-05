"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as core from "../memory-service";

/**
 * Memory Server Actions (T093). Each re-checks the owner (FR-029); inputs are
 * validated in `memory-service.ts`. One memory per call: there is no bulk accept.
 */
export async function decideMemoryProposal(input: {
  memoryId: string;
  decision: "accept" | "reject";
  text?: string;
}) {
  return withOwner(async (o) =>
    core.decideMemoryProposal(await getDb(), o.ownerId, input),
  );
}
export async function editMemory(input: { memoryId: string; text: string }) {
  return withOwner(async (o) =>
    core.editMemory(await getDb(), o.ownerId, input),
  );
}
export async function deleteMemory(input: { memoryId: string }) {
  return withOwner(async (o) =>
    core.deleteMemory(await getDb(), o.ownerId, input),
  );
}
export async function listMemory(input: { personaId: string }) {
  return withOwner(async (o) =>
    core.listMemory(await getDb(), o.ownerId, input),
  );
}

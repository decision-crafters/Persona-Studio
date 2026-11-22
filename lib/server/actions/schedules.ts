"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as core from "../schedules/service";
import * as proposals from "../schedules/proposals";

/**
 * Schedule Server Actions (012 contracts/schedules.md). Each re-checks the owner
 * (FR-029); inputs are validated in `schedules/service.ts`.
 */
export async function scheduleSettings() {
  return withOwner(async () => core.scheduleSettings());
}
export async function listSchedules(
  input: { personaId: string } | { roomId: string },
) {
  return withOwner(async (o) =>
    core.listSchedules(await getDb(), o.ownerId, input),
  );
}
export async function createSchedule(input: Record<string, unknown>) {
  return withOwner(async (o) =>
    core.createSchedule(await getDb(), o.ownerId, input),
  );
}
export async function updateSchedule(input: Record<string, unknown>) {
  return withOwner(async (o) =>
    core.updateSchedule(await getDb(), o.ownerId, input),
  );
}
export async function setScheduleEnabled(input: {
  id: string;
  enabled: boolean;
}) {
  return withOwner(async (o) =>
    core.setScheduleEnabled(await getDb(), o.ownerId, input),
  );
}
export async function deleteSchedule(input: { id: string }) {
  return withOwner(async (o) =>
    core.deleteSchedule(await getDb(), o.ownerId, input),
  );
}
export async function runScheduleNow(input: { id: string }) {
  return withOwner(async (o) =>
    core.runScheduleNow(await getDb(), o.ownerId, input),
  );
}
export async function setSchedulePreapprovals(input: {
  id: string;
  toolIds: string[];
}) {
  return withOwner(async (o) =>
    core.setSchedulePreapprovals(await getDb(), o.ownerId, input),
  );
}
export async function updateRunNote(input: {
  runId: string;
  nextNote: string | null;
}) {
  return withOwner(async (o) =>
    core.updateRunNote(await getDb(), o.ownerId, input),
  );
}
export async function setScheduleWebhook(input: {
  id: string;
  url: string;
  events: string[];
  content: "link" | "summary";
}) {
  return withOwner(async (o) =>
    core.setScheduleWebhook(await getDb(), o.ownerId, input),
  );
}
export async function removeScheduleWebhook(input: { id: string }) {
  return withOwner(async (o) =>
    core.removeScheduleWebhook(await getDb(), o.ownerId, input),
  );
}
export async function testScheduleWebhook(input: { id: string }) {
  return withOwner(async (o) =>
    core.testScheduleWebhook(await getDb(), o.ownerId, input),
  );
}
export async function decideScheduleProposal(input: {
  proposalId: string;
  decision: "accept" | "reject";
  edits?: Record<string, unknown>;
}) {
  return withOwner(async (o) =>
    proposals.decideScheduleProposal(await getDb(), o.ownerId, input),
  );
}
export async function runForConversation(input: { conversationId: string }) {
  return withOwner(async (o) =>
    core.runForConversationView(await getDb(), o.ownerId, input),
  );
}
export async function listRuns(input: {
  filter?: "needs_you" | "problems" | "all";
  personaId?: string;
  roomId?: string;
}) {
  return withOwner(async (o) => core.listRuns(await getDb(), o.ownerId, input));
}
export async function countRunsNeedingOwner() {
  return withOwner(async (o) =>
    core.countRunsNeedingOwner(await getDb(), o.ownerId),
  );
}

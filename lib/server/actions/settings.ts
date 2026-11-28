"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import * as svc from "../settings-service";

/** Settings Server Actions (001 T105). Report key presence only, never values. */
export async function getSettings() {
  return withOwner(async (o) => svc.getSettings(await getDb(), o.ownerId));
}
export async function listChatModels() {
  return withOwner(async (o) => svc.listChatModels(await getDb(), o.ownerId));
}
export async function setDefaultChatModel(input: { model: string | null }) {
  return withOwner(async (o) =>
    svc.setDefaultChatModel(await getDb(), o.ownerId, input),
  );
}
export async function testChatModel(input: { model?: string } = {}) {
  return withOwner(async (o) =>
    svc.testChatModel(await getDb(), o.ownerId, input),
  );
}
/** 002 FR-004: Rooms on or off. Off hides rooms; it never deletes them. */
export async function setRoomsEnabled(input: { enabled: boolean }) {
  return withOwner(async (o) =>
    svc.setRoomsEnabled(await getDb(), o.ownerId, input),
  );
}
/** 016 FR-013: the public demo on or off (off by default). */
export async function setDemoEnabled(input: { enabled: boolean }) {
  return withOwner(async (o) =>
    svc.setDemoEnabled(await getDb(), o.ownerId, input),
  );
}

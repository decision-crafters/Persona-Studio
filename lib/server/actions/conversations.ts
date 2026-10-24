"use server";
import { z } from "zod";
import { getDb } from "../db/client";
import * as repo from "../repos/conversations";
import { getCitation as getCitationRow } from "../repos/citations";
import { getPersona } from "../repos/personas";
import { withOwner } from "../require-owner";
import { fail, ok } from "./result";

/** Conversation Server Actions (server-actions.md › Conversations). */
export async function createConversation(input: { personaId: string }) {
  return withOwner(async (owner) => {
    const db = await getDb();
    if (!(await getPersona(db, owner.ownerId, input.personaId)))
      return fail("not_found", "Persona not found");
    const row = await repo.createConversation(
      db,
      owner.ownerId,
      input.personaId,
    );
    return ok({
      id: row.id,
      title: row.title,
      updatedAt: row.lastMessageAt.toISOString(),
    });
  });
}

export async function renameConversation(input: { id: string; title: string }) {
  return withOwner(async (owner) => {
    const t = z.string().trim().min(1).max(80).safeParse(input.title);
    if (!t.success)
      return fail("invalid_input", "Title must be 1–80 characters");
    const row = await repo.renameConversation(
      await getDb(),
      owner.ownerId,
      input.id,
      t.data,
    );
    return row
      ? ok({ id: row.id })
      : fail("not_found", "Conversation not found");
  });
}

export async function deleteConversation(input: { id: string }) {
  return withOwner(async (owner) =>
    (await repo.deleteConversation(await getDb(), owner.ownerId, input.id))
      ? ok({ id: input.id })
      : fail("not_found", "Conversation not found"),
  );
}

export async function getCitation(input: { citationId: string }) {
  return withOwner(async (owner) => {
    const dto = await getCitationRow(
      await getDb(),
      owner.ownerId,
      input.citationId,
    );
    return dto ? ok(dto) : fail("not_found", "Citation not found");
  });
}

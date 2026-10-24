"use server";
import { z } from "zod";
import { getDb } from "../db/client";
import * as repo from "../repos/personas";
import { withOwner } from "../require-owner";
import { fail, ok } from "./result";

/** Persona Server Actions (T039, contracts/server-actions.md › Personas). */
const avatar = z.union([
  z.object({
    kind: z.literal("preset"),
    index: z.number().int().min(0).max(63),
  }),
  z.object({ kind: z.literal("image"), blobPath: z.string().max(500) }),
]);
const fields = {
  name: z.string().trim().min(1).max(80),
  identity: z.string().max(140),
  backstory: z.string().max(4000),
  values: z.array(z.string().trim().min(1).max(80)).max(12),
  voiceGuide: z.string().max(2000),
  warmth: z.number().int().min(0).max(100),
  directness: z.number().int().min(0).max(100),
  avatar,
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  boundaries: z.array(z.string().trim().min(1).max(300)).max(20),
  chatModel: z.string().max(120).nullable(),
};
const createInput = z.object(fields).partial().required({ name: true });
const patchInput = z.object(fields).partial();

export async function createPersona(input: z.input<typeof createInput>) {
  return withOwner(async (owner) => {
    const p = createInput.safeParse(input);
    if (!p.success)
      return fail("invalid_input", "Check the persona fields", p.error.issues);
    const row = await repo.createPersona(await getDb(), owner.ownerId, p.data);
    return ok({ id: row.id, slug: row.slug });
  });
}

export async function updatePersona(input: {
  id: string;
  patch: z.input<typeof patchInput>;
}) {
  return withOwner(async (owner) => {
    const p = patchInput.safeParse(input.patch);
    if (!p.success)
      return fail("invalid_input", "Check the persona fields", p.error.issues);
    const row = await repo.updatePersona(
      await getDb(),
      owner.ownerId,
      input.id,
      p.data,
    );
    if (!row) return fail("not_found", "Persona not found");
    return ok({ id: row.id, version: row.currentVersion });
  });
}

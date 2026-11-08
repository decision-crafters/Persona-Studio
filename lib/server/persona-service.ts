import "server-only";
import { z } from "zod";
import type { Db } from "./db/client";
import { fail, ok, type ActionResult } from "./actions/result";
import {
  exportPersonaFile,
  parsePersonaFile,
  personaFileName,
  versionSummary,
  type ImportReview,
  type VersionSnapshot,
} from "../persona-format";
import { deletePersona } from "./persona-delete";
import { acceptedMemoryTexts } from "./repos/memory";
import {
  createPersona,
  getPersona,
  listPersonaVersionRows,
} from "./repos/personas";

/**
 * Persona portability, versions and hard delete (001 US5, R5). Every function takes the
 * owner id from `withOwner`. Export is built from an allow-list (`lib/persona-format.ts`),
 * so credentials, tool sources and `*_ciphertext` values can never be included (FR-025,
 * 010 FR-014); memories only when the owner opts in, accepted ones only (C-12).
 */
const exportInput = z.object({
  id: z.string().min(1),
  includeMemory: z.boolean().default(false),
});

export async function exportPersona(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ filename: string; json: string }>> {
  const parsed = exportInput.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a persona");
  const persona = await getPersona(db, ownerId, parsed.data.id);
  if (!persona) return fail("not_found", "Persona not found");
  const memories = parsed.data.includeMemory
    ? await acceptedMemoryTexts(db, ownerId, persona.id)
    : undefined;
  const file = exportPersonaFile(persona, memories ? { memories } : {});
  return ok({
    filename: personaFileName(persona.name),
    json: JSON.stringify(file, null, 2),
  });
}

const importInput = z.object({ text: z.string().max(1_000_000) });

/** Parse only, for the review screen (T101). Nothing is stored. */
export function previewImport(input: unknown): ActionResult<ImportReview> {
  const parsed = importInput.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a persona file");
  const bytes = Buffer.byteLength(parsed.data.text, "utf8");
  return ok(parsePersonaFile(parsed.data.text, bytes));
}

/**
 * Creates a persona from a file the owner reviewed. The file is parsed again on the
 * server; nothing the browser sends besides the file text is trusted. The first version
 * is recorded with origin "import".
 */
export async function importPersona(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string }>> {
  const preview = previewImport(input);
  if (!preview.ok) return preview;
  const review = preview.data;
  if (!review.ok) return fail("invalid_input", review.error);
  const f = review.fields;
  const row = await createPersona(
    db,
    ownerId,
    {
      name: f.name,
      identity: f.identity,
      backstory: f.backstory,
      values: f.values,
      voiceGuide: f.voiceGuide,
      warmth: f.warmth,
      directness: f.directness,
      // An imported file may leave boundaries out; the defaults then apply (FR-004).
      ...(f.boundaries.length ? { boundaries: f.boundaries } : {}),
      ...(f.accent ? { accent: f.accent } : {}),
      ...(f.avatarPreset !== undefined
        ? { avatar: { kind: "preset" as const, index: f.avatarPreset } }
        : {}),
    },
    { origin: "import" },
  );
  return ok({ id: row.id, slug: row.slug });
}

const deleteInput = z.object({
  id: z.string().min(1),
  confirmName: z.string(),
});

/**
 * Hard delete (FR-002) after the owner types the persona's name exactly. Built on 009's
 * `deletePersona` (rows in one transaction, files queued and deleted after the commit)
 * and 010's sign-in release (sign-ins only this persona used are revoked).
 */
export async function deletePersonaConfirmed(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteInput.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Type the persona's name");
  const persona = await getPersona(db, ownerId, parsed.data.id);
  if (!persona) return fail("not_found", "Persona not found");
  if (parsed.data.confirmName.trim() !== persona.name)
    return fail(
      "invalid_input",
      "The name doesn't match. Type it exactly as shown to delete this persona.",
    );
  if (!(await deletePersona(db, ownerId, persona.id)))
    return fail("not_found", "Persona not found");
  return ok({ id: persona.id });
}

export type PersonaVersionDTO = {
  version: number;
  origin: "create" | "user_edit" | "import";
  createdAt: string;
  changes: string[];
};

/** Every saved version, newest first, with a change summary (FR-005, T121). */
export async function listPersonaVersions(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<PersonaVersionDTO[]>> {
  const parsed = z.object({ personaId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a persona");
  if (!(await getPersona(db, ownerId, parsed.data.personaId)))
    return fail("not_found", "Persona not found");
  const rows = await listPersonaVersionRows(db, ownerId, parsed.data.personaId);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ok(
    rows
      .map((r, i) => {
        const parent =
          (r.parentVersionId && byId.get(r.parentVersionId)) ||
          (i > 0 ? rows[i - 1] : null);
        return {
          version: r.version,
          origin: r.origin,
          createdAt: r.createdAt.toISOString(),
          changes: versionSummary(
            r.snapshot as unknown as VersionSnapshot,
            parent ? (parent.snapshot as unknown as VersionSnapshot) : null,
            r.origin,
          ),
        };
      })
      .reverse(),
  );
}

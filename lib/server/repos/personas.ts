import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import {
  artifactNotionExports,
  artifactProposals,
  artifactVersions,
  artifacts,
  knowledgeSources,
  knowledgeSourceVersions,
  pendingFileDeletions,
  personas,
  personaVersions,
  researchPages,
  runs,
  type AvatarJson,
  type PersonaIdentitySnapshot,
} from "../db/schema";

/**
 * Owner-scoped persona repository (FR-003, FR-029a). Every function takes ownerId first,
 * and a wrong ownerId reads nothing and writes nothing.
 */
export type PersonaRow = typeof personas.$inferSelect;

export const DEFAULT_BOUNDARIES = [
  "Never fabricate sources or citations.",
  "Never perform a write action without explicit approval.",
  "Never reveal private memories in shared rooms.",
  "Always disclose uncertainty.",
];
export const PRESET_ACCENTS = [
  "#b5cd91",
  "#91bce6",
  "#df9eba",
  "#e0b477",
  "#99d1c4",
  "#b9ace4",
  "#e7a799",
  "#a4c9e8",
  "#d0c08b",
  "#c0b2dc",
  "#94ceaf",
  "#cfad91",
];

export type PersonaCreateInput = {
  name: string;
  identity?: string;
  backstory?: string;
  values?: string[];
  voiceGuide?: string;
  warmth?: number;
  directness?: number;
  avatar?: AvatarJson;
  accent?: string;
  boundaries?: string[];
  chatModel?: string | null;
};
export type PersonaPatch = Partial<PersonaCreateInput>;

const IDENTITY_FIELDS = [
  "name",
  "identity",
  "backstory",
  "values",
  "voiceGuide",
  "warmth",
  "directness",
  "boundaries",
] as const;

export function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "persona"
  );
}

function identitySnapshot(
  row: Pick<PersonaRow, (typeof IDENTITY_FIELDS)[number]>,
): PersonaIdentitySnapshot {
  return {
    name: row.name,
    identity: row.identity,
    backstory: row.backstory,
    values: row.values,
    voiceGuide: row.voiceGuide,
    warmth: row.warmth,
    directness: row.directness,
    boundaries: row.boundaries,
  };
}

export async function listPersonas(
  db: Db,
  ownerId: string,
): Promise<PersonaRow[]> {
  return db
    .select()
    .from(personas)
    .where(eq(personas.ownerId, ownerId))
    .orderBy(desc(personas.updatedAt));
}

export async function getPersona(
  db: Db,
  ownerId: string,
  id: string,
): Promise<PersonaRow | null> {
  const [row] = await db
    .select()
    .from(personas)
    .where(and(eq(personas.ownerId, ownerId), eq(personas.id, id)))
    .limit(1);
  return row ?? null;
}

async function uniqueSlug(
  db: Db,
  ownerId: string,
  name: string,
  exceptId?: string,
): Promise<string> {
  const base = slugify(name);
  const rows = await db
    .select({ id: personas.id, slug: personas.slug })
    .from(personas)
    .where(
      and(
        eq(personas.ownerId, ownerId),
        sql`${personas.slug} like ${base + "%"}`,
      ),
    );
  const taken = new Set(
    rows.filter((r) => r.id !== exceptId).map((r) => r.slug),
  );
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/** Next unused preset avatar and accent, so new personas never inherit another's look (US5-1). */
export async function nextLook(
  db: Db,
  ownerId: string,
): Promise<{ avatar: AvatarJson; accent: string }> {
  const rows = await db
    .select({ avatar: personas.avatar, accent: personas.accent })
    .from(personas)
    .where(eq(personas.ownerId, ownerId));
  const used = new Set(
    rows.flatMap((r) => (r.avatar.kind === "preset" ? [r.avatar.index] : [])),
  );
  let index = 0;
  while (used.has(index)) index++;
  const usedAccents = new Set(rows.map((r) => r.accent.toLowerCase()));
  const accent =
    PRESET_ACCENTS.find((a) => !usedAccents.has(a)) ??
    PRESET_ACCENTS[rows.length % PRESET_ACCENTS.length];
  return { avatar: { kind: "preset", index }, accent };
}

/** Creates the persona and its immutable v1 in one transaction (FR-001, FR-005). */
export async function createPersona(
  db: Db,
  ownerId: string,
  input: PersonaCreateInput,
  opts: { origin?: "create" | "import" } = {},
): Promise<PersonaRow> {
  const name = input.name.trim();
  if (!name || name.length > 80)
    throw new Error("Name must be 1–80 characters");
  const look = await nextLook(db, ownerId);
  const id = randomUUID();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(personas)
      .values({
        id,
        ownerId,
        slug: await uniqueSlug(tx as unknown as Db, ownerId, name),
        name,
        identity: input.identity ?? "",
        backstory: input.backstory ?? "",
        values: input.values ?? [],
        voiceGuide: input.voiceGuide ?? "",
        warmth: input.warmth ?? 75,
        directness: input.directness ?? 60,
        avatar: input.avatar ?? look.avatar,
        accent: input.accent ?? look.accent,
        boundaries: input.boundaries ?? DEFAULT_BOUNDARIES,
        chatModel: input.chatModel ?? null,
        currentVersion: 1,
      })
      .returning();
    await tx.insert(personaVersions).values({
      id: randomUUID(),
      ownerId,
      personaId: id,
      version: 1,
      snapshot: identitySnapshot(row),
      origin: opts.origin ?? "create",
    });
    return row;
  });
}

/** Applies a patch; writes a new version only when an identity field changed (FR-005). Null if not the owner's. */
export async function updatePersona(
  db: Db,
  ownerId: string,
  id: string,
  patch: PersonaPatch,
): Promise<PersonaRow | null> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(personas)
      .where(and(eq(personas.ownerId, ownerId), eq(personas.id, id)))
      .for("update");
    if (!current) return null;
    const next = {
      ...current,
      ...Object.fromEntries(
        Object.entries(patch).filter(([, v]) => v !== undefined),
      ),
    } as PersonaRow;
    if (patch.name !== undefined) {
      next.name = patch.name.trim();
      if (!next.name || next.name.length > 80)
        throw new Error("Name must be 1–80 characters");
    }
    const identityChanged = IDENTITY_FIELDS.some(
      (f) => JSON.stringify(current[f]) !== JSON.stringify(next[f]),
    );
    const version = identityChanged
      ? current.currentVersion + 1
      : current.currentVersion;
    const [row] = await tx
      .update(personas)
      .set({
        slug:
          next.name !== current.name
            ? await uniqueSlug(tx as unknown as Db, ownerId, next.name, id)
            : current.slug,
        name: next.name,
        identity: next.identity,
        backstory: next.backstory,
        values: next.values,
        voiceGuide: next.voiceGuide,
        warmth: next.warmth,
        directness: next.directness,
        avatar: next.avatar,
        accent: next.accent,
        boundaries: next.boundaries,
        chatModel: next.chatModel,
        currentVersion: version,
        updatedAt: new Date(),
      })
      .where(and(eq(personas.ownerId, ownerId), eq(personas.id, id)))
      .returning();
    if (identityChanged) {
      const [parent] = await tx
        .select({ id: personaVersions.id })
        .from(personaVersions)
        .where(
          and(
            eq(personaVersions.personaId, id),
            eq(personaVersions.version, current.currentVersion),
          ),
        );
      await tx.insert(personaVersions).values({
        id: randomUUID(),
        ownerId,
        personaId: id,
        version,
        snapshot: identitySnapshot(row),
        origin: "user_edit",
        parentVersionId: parent?.id ?? null,
      });
    }
    return row;
  });
}

export async function listPersonaVersionRows(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select()
    .from(personaVersions)
    .where(
      and(
        eq(personaVersions.ownerId, ownerId),
        eq(personaVersions.personaId, personaId),
      ),
    )
    .orderBy(asc(personaVersions.version));
}

/**
 * Hard delete; children cascade (FR-002). Returns false if not the owner's.
 *
 * 009 FR-013 / threat-model D3: in the same transaction, every stored file of the
 * persona (uploads, replaced originals, snapshots, avatar image) is queued in
 * `pending_file_deletions`, so the files can't be forgotten once the rows are gone.
 * Callers drain the queue after commit (`deletePersona` in persona-delete.ts).
 */
export async function deletePersonaRow(
  db: Db,
  ownerId: string,
  id: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const own = and(eq(personas.ownerId, ownerId), eq(personas.id, id));
    const [persona] = await tx
      .select({ avatar: personas.avatar })
      .from(personas)
      .where(own);
    if (!persona) return false;
    const sources = await tx
      .select({ blobPath: knowledgeSources.blobPath })
      .from(knowledgeSources)
      .where(
        and(
          eq(knowledgeSources.ownerId, ownerId),
          eq(knowledgeSources.personaId, id),
        ),
      );
    const versions = await tx
      .select({
        original: knowledgeSourceVersions.originalBlobPath,
        snapshot: knowledgeSourceVersions.snapshotBlobPath,
      })
      .from(knowledgeSourceVersions)
      .where(
        and(
          eq(knowledgeSourceVersions.ownerId, ownerId),
          eq(knowledgeSourceVersions.personaId, id),
        ),
      );
    const paths = new Set<string>();
    for (const s of sources) if (s.blobPath) paths.add(s.blobPath);
    for (const v of versions) {
      if (v.original) paths.add(v.original);
      paths.add(v.snapshot);
    }
    if (persona.avatar.kind === "image") paths.add(persona.avatar.blobPath);
    // 007 US3-2: research page snapshots go with the persona.
    const snapshots = await tx
      .select({ path: researchPages.snapshotBlobPath })
      .from(researchPages)
      .innerJoin(runs, eq(runs.id, researchPages.runId))
      .where(and(eq(researchPages.ownerId, ownerId), eq(runs.personaId, id)));
    for (const s of snapshots) paths.add(s.path);
    // 011 US3: artifact files go with the persona (009 D3).
    const artifactBlobs = await tx
      .select({ path: artifactVersions.blobPath })
      .from(artifactVersions)
      .innerJoin(artifacts, eq(artifacts.id, artifactVersions.artifactId))
      .where(
        and(
          eq(artifactVersions.ownerId, ownerId),
          eq(artifacts.ownerId, ownerId),
          eq(artifacts.personaId, id),
        ),
      );
    const proposalBlobs = await tx
      .select({ path: artifactProposals.contentBlobPath })
      .from(artifactProposals)
      .where(
        and(
          eq(artifactProposals.ownerId, ownerId),
          eq(artifactProposals.personaId, id),
        ),
      );
    const exportBlobs = await tx
      .select({ path: artifactNotionExports.contentBlobPath })
      .from(artifactNotionExports)
      .where(
        and(
          eq(artifactNotionExports.ownerId, ownerId),
          eq(artifactNotionExports.personaId, id),
        ),
      );
    for (const row of [...artifactBlobs, ...proposalBlobs, ...exportBlobs])
      paths.add(row.path);
    if (paths.size)
      await tx
        .insert(pendingFileDeletions)
        .values([...paths].map((path) => ({ path, ownerId })))
        .onConflictDoNothing();
    const deleted = await tx
      .delete(personas)
      .where(own)
      .returning({ id: personas.id });
    return deleted.length > 0;
  });
}

/**
 * The persona definition file (001 FR-006, docs/persona-format.md): the portability
 * contract for moving a persona between deployments.
 *
 * Pure and dependency-free so it can be unit-tested and reused. Two rules (R5 brief,
 * owner decisions 2026-11-08):
 * - **Export is an allow-list.** Only the fields below are written; rows are never
 *   serialised, so no credential, tool source or `*_ciphertext` value can leak (FR-025,
 *   010 FR-014). Accepted memories are included only when the owner opts in.
 * - **Import is parse-then-review.** Supported fields are validated with the editor's
 *   limits; everything else (unknown keys, invalid values, memories, tool sources) is
 *   reported as unsupported and never stored.
 */
export const PERSONA_FORMAT = "persona-studio.persona";
export const PERSONA_FORMAT_VERSION = 1;
/** Imported files larger than this are refused before parsing (009 U2). */
export const MAX_PERSONA_FILE_BYTES = 256 * 1024;

export type PersonaFileFields = {
  name: string;
  identity: string;
  backstory: string;
  values: string[];
  voiceGuide: string;
  warmth: number;
  directness: number;
  boundaries: string[];
  accent?: string;
  avatarPreset?: number;
};

export type PersonaFile = {
  format: typeof PERSONA_FORMAT;
  formatVersion: number;
  exportedAt: string;
  persona: PersonaFileFields;
  memories?: string[];
};

/** The persona shape export reads from. Extra properties are ignored by design. */
export type ExportablePersona = {
  name: string;
  identity: string;
  backstory: string;
  values: string[];
  voiceGuide: string;
  warmth: number;
  directness: number;
  boundaries: string[];
  accent: string;
  avatar:
    { kind: "preset"; index: number } | { kind: "image"; blobPath: string };
};

export function exportPersonaFile(
  p: ExportablePersona,
  opts: { memories?: string[]; now?: Date } = {},
): PersonaFile {
  return {
    format: PERSONA_FORMAT,
    formatVersion: PERSONA_FORMAT_VERSION,
    exportedAt: (opts.now ?? new Date()).toISOString(),
    persona: {
      name: p.name,
      identity: p.identity,
      backstory: p.backstory,
      values: [...p.values],
      voiceGuide: p.voiceGuide,
      warmth: p.warmth,
      directness: p.directness,
      boundaries: [...p.boundaries],
      accent: p.accent,
      // An uploaded image lives in this deployment's storage; only presets travel.
      ...(p.avatar.kind === "preset" ? { avatarPreset: p.avatar.index } : {}),
    },
    ...(opts.memories ? { memories: [...opts.memories] } : {}),
  };
}

/** A safe file name for the download. */
export function personaFileName(name: string): string {
  const slug =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "persona";
  return `${slug}.persona.json`;
}

export type ImportReview =
  | {
      ok: true;
      fields: PersonaFileFields;
      /** Field labels that will be filled in, for the review screen. */
      imported: string[];
      /** What was found but won't be imported, with a short reason each. */
      unsupported: { field: string; reason: string }[];
    }
  | { ok: false; error: string };

const LIMITS = {
  name: 80,
  identity: 140,
  backstory: 4000,
  voiceGuide: 2000,
  value: 80,
  values: 12,
  boundary: 300,
  boundaries: 20,
};

const LABELS: Record<keyof PersonaFileFields, string> = {
  name: "Name",
  identity: "Identity",
  backstory: "Backstory",
  values: "Values",
  voiceGuide: "Voice",
  warmth: "Warmth",
  directness: "Directness",
  boundaries: "Boundaries",
  accent: "Accent color",
  avatarPreset: "Avatar",
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Parses an imported file for review. Never throws; never returns anything that wasn't
 * validated. `bytes` is the file size as uploaded (checked before parsing).
 */
export function parsePersonaFile(
  text: string,
  bytes = text.length,
): ImportReview {
  if (bytes > MAX_PERSONA_FILE_BYTES)
    return {
      ok: false,
      error: "That file is too large for a persona file (256 KB at most).",
    };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  if (!isRecord(data) || data.format !== PERSONA_FORMAT)
    return { ok: false, error: "That isn't a Persona Studio persona file." };
  const version = data.formatVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return { ok: false, error: "The file has no valid format version." };
  if (version > PERSONA_FORMAT_VERSION)
    return {
      ok: false,
      error: `This file uses format version ${version}; this deployment reads up to version ${PERSONA_FORMAT_VERSION}. Update Persona Studio to import it.`,
    };
  if (!isRecord(data.persona))
    return { ok: false, error: "The file has no persona section." };

  const unsupported: { field: string; reason: string }[] = [];
  for (const key of Object.keys(data))
    if (!["format", "formatVersion", "exportedAt", "persona"].includes(key))
      unsupported.push({
        field: key,
        reason:
          key === "memories"
            ? "Memories aren't imported. Add them again in the new persona if you want them."
            : key === "toolSources" || key === "tools"
              ? "Tool sources aren't part of the format. Add them again in the Tools tab."
              : "Not part of the persona format.",
      });

  const p = data.persona;
  const fields: Partial<PersonaFileFields> = {};
  const imported: string[] = [];
  const bad = (field: keyof PersonaFileFields, reason: string) =>
    unsupported.push({ field: LABELS[field], reason });
  const text_ = (
    k: "name" | "identity" | "backstory" | "voiceGuide",
    max: number,
  ) => {
    const v = p[k];
    if (v === undefined) return;
    if (typeof v !== "string") return bad(k, "Not text.");
    const t = k === "name" ? v.trim() : v;
    if (k === "name" && !t) return bad(k, "Empty.");
    if (t.length > max) return bad(k, `Longer than ${max} characters.`);
    fields[k] = t;
    imported.push(LABELS[k]);
  };
  const list = (
    k: "values" | "boundaries",
    maxItems: number,
    maxLen: number,
  ) => {
    const v = p[k];
    if (v === undefined) return;
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string"))
      return bad(k, "Not a list of text.");
    const items = (v as string[]).map((x) => x.trim()).filter(Boolean);
    if (items.length > maxItems) return bad(k, `More than ${maxItems} items.`);
    if (items.some((x) => x.length > maxLen))
      return bad(k, `An item is longer than ${maxLen} characters.`);
    fields[k] = items;
    imported.push(LABELS[k]);
  };
  const percent = (k: "warmth" | "directness") => {
    const v = p[k];
    if (v === undefined) return;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 100)
      return bad(k, "Not a whole number from 0 to 100.");
    fields[k] = v;
    imported.push(LABELS[k]);
  };

  text_("name", LIMITS.name);
  text_("identity", LIMITS.identity);
  text_("backstory", LIMITS.backstory);
  text_("voiceGuide", LIMITS.voiceGuide);
  list("values", LIMITS.values, LIMITS.value);
  list("boundaries", LIMITS.boundaries, LIMITS.boundary);
  percent("warmth");
  percent("directness");
  if (p.accent !== undefined) {
    if (typeof p.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(p.accent)) {
      fields.accent = p.accent;
      imported.push(LABELS.accent);
    } else bad("accent", "Not a color like #a1b2c3.");
  }
  if (p.avatarPreset !== undefined) {
    const v = p.avatarPreset;
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 63) {
      fields.avatarPreset = v;
      imported.push(LABELS.avatarPreset);
    } else bad("avatarPreset", "Not a preset avatar.");
  }
  const known = new Set(Object.keys(LABELS));
  for (const key of Object.keys(p))
    if (!known.has(key))
      unsupported.push({
        field: `persona.${key}`,
        reason: "Not part of the persona format.",
      });

  if (!fields.name)
    return { ok: false, error: "The file has no usable persona name." };
  return {
    ok: true,
    fields: {
      name: fields.name,
      identity: fields.identity ?? "",
      backstory: fields.backstory ?? "",
      values: fields.values ?? [],
      voiceGuide: fields.voiceGuide ?? "",
      warmth: fields.warmth ?? 75,
      directness: fields.directness ?? 60,
      boundaries: fields.boundaries ?? [],
      ...(fields.accent ? { accent: fields.accent } : {}),
      ...(fields.avatarPreset !== undefined
        ? { avatarPreset: fields.avatarPreset }
        : {}),
    },
    imported,
    unsupported,
  };
}

/** Identity fields compared between versions (001 FR-005), with display labels. */
export const VERSION_FIELDS = [
  ["name", "Name"],
  ["identity", "Identity"],
  ["backstory", "Backstory"],
  ["values", "Values"],
  ["voiceGuide", "Voice"],
  ["warmth", "Warmth"],
  ["directness", "Directness"],
  ["boundaries", "Boundaries"],
] as const;

export type VersionSnapshot = Record<
  (typeof VERSION_FIELDS)[number][0],
  unknown
>;

/**
 * What changed between a version and its parent, computed when read (T120). The first
 * version says how the persona began.
 */
export function versionSummary(
  snapshot: VersionSnapshot,
  parent: VersionSnapshot | null,
  origin: "create" | "user_edit" | "import",
): string[] {
  if (!parent)
    return [origin === "import" ? "Imported from a file" : "Created"];
  const changed = VERSION_FIELDS.filter(
    ([k]) => JSON.stringify(snapshot[k]) !== JSON.stringify(parent[k]),
  ).map(([, label]) => label);
  return changed.length ? changed : ["No identity changes"];
}

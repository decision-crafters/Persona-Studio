import { createHash } from "node:crypto";
import { detectToolDrift } from "ai";

/**
 * Tool-definition fingerprints (research R8 "Drift", T080).
 *
 * A fingerprint pins what the owner reviewed: description, title, input schema and
 * annotations. The AI SDK's `fingerprintTools` leaves annotations out, but a server
 * that flips `readOnlyHint` changes the tool's classification, so it counts as drift.
 */
export type ToolDefinition = {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: unknown;
  annotations?: Record<string, unknown>;
};

/** JSON with object keys sorted at every level, so equal definitions hash equally. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value as object)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map(
        (k) =>
          `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`,
      )
      .join(",")}}`;
  return JSON.stringify(value ?? null);
}

export function fingerprintDefinition(def: ToolDefinition): string {
  return createHash("sha256")
    .update(
      canonicalJson({
        title: def.title,
        description: def.description ?? "",
        inputSchema: def.inputSchema ?? {},
        annotations: def.annotations ?? {},
      }),
    )
    .digest("hex");
}

export function fingerprintDefinitions(
  defs: ToolDefinition[],
): Record<string, string> {
  return Object.fromEntries(
    defs.map((d) => [d.name, fingerprintDefinition(d)]),
  );
}

/** Tools added, removed or changed since the baseline the owner accepted. */
export function diffFingerprints(
  current: Record<string, string>,
  baseline: Record<string, string>,
) {
  return detectToolDrift(current, baseline);
}

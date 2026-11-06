import type { ToolApprovalStatus } from "ai";

/**
 * Tool classification and approval policy (research R8, T079), with the R3 rules from
 * spec clarification 2026-11-03 (roadmap C-11):
 * - every exposed tool call needs the user's approval (`auto` is not offered);
 * - only `read` tools can be enabled; `write` and `unknown` stay `off` and are never
 *   given to the model until the security review exists (stage R11).
 */
export type ToolKind = "read" | "write" | "unknown";
export type ToolPermission = "auto" | "approval" | "off";
export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
};

/** Annotations are untrusted hints: only an explicit `readOnlyHint: true` makes a read tool. */
export function classifyTool(
  annotations: ToolAnnotations | undefined,
): ToolKind {
  if (
    annotations?.readOnlyHint === true &&
    annotations.destructiveHint !== true
  )
    return "read";
  if (annotations?.readOnlyHint === false || annotations?.destructiveHint)
    return "write";
  return "unknown";
}

/** Permissions the owner may choose for a tool of this kind in R3. */
export function allowedPermissions(kind: ToolKind): ToolPermission[] {
  return kind === "read" ? ["approval", "off"] : ["off"];
}

/** Why a permission is refused, or null when it is allowed. */
export function permissionError(
  kind: ToolKind,
  permission: ToolPermission,
): string | null {
  if (allowedPermissions(kind).includes(permission)) return null;
  if (permission === "auto")
    return "Automatic isn't available yet: every tool call needs your approval.";
  return "Write tools stay off until the security review is done.";
}

export type PolicyTool = {
  kind: ToolKind;
  permission: ToolPermission;
  drifted: boolean;
  sourceEnabled: boolean;
};

/** Whether the model may see this tool at all (FR-021, C-11). */
export function isExposed(t: PolicyTool): boolean {
  return (
    t.sourceEnabled &&
    !t.drifted &&
    t.kind === "read" &&
    (t.permission === "approval" || t.permission === "auto")
  );
}

/**
 * The approval decision for a call to `t`. Exposed tools always wait for the user
 * (a stored `auto` from an older build is treated as `approval`). Anything else is
 * denied without running, as a second line of defense behind `isExposed`.
 */
export function approvalFor(t: PolicyTool | undefined): ToolApprovalStatus {
  if (t && isExposed(t)) return { type: "user-approval" };
  return {
    type: "denied",
    reason: "This tool isn't enabled for this persona.",
  };
}

/** The internal memory tool (T092). Not an MCP tool: MCP names are always `source__tool`. */
export const PROPOSE_MEMORY_TOOL = "propose_memory";

/**
 * Approval for any tool the model calls in chat (roadmap C-12). `propose_memory` needs
 * no tool card: it only writes a `proposed` row with no effect until the owner accepts
 * the memory proposal card, which is its approval. It is matched by exact name and only
 * when no MCP policy claims that name; every other tool goes through `approvalFor`,
 * so a tool without a policy stays denied.
 */
export function chatApprovalFor(
  toolName: string,
  policy: PolicyTool | undefined,
): ToolApprovalStatus {
  if (toolName === PROPOSE_MEMORY_TOOL && !policy) return "not-applicable";
  return approvalFor(policy);
}

/** What the approval card shows besides the arguments (FR-022). */
export type ApprovalDescriptor = {
  personaId: string;
  personaName: string;
  toolName: string;
  toolSourceName: string;
  kind: ToolKind;
};

export function slugifySource(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return slug || "source";
}

/**
 * The name the model sees: `{sourceSlug}__{toolName}`, limited to the characters and
 * length that OpenAI-compatible providers accept (`^[a-zA-Z0-9_-]{1,64}$`).
 */
export function namespacedToolName(
  sourceSlug: string,
  toolName: string,
): string {
  const safe = toolName.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${sourceSlug}__${safe}`.slice(0, 64);
}

/** Assigns unique slugs to sources that share a name ("notes", "notes_2", …). */
export function uniqueSlugs(
  sources: { id: string; name: string }[],
): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const s of sources) {
    const base = slugifySource(s.name);
    let slug = base;
    for (let i = 2; used.has(slug); i++) slug = `${base}_${i}`;
    used.add(slug);
    out.set(s.id, slug);
  }
  return out;
}

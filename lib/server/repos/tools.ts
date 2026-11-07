import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import { toolSources, tools } from "../db/schema";
import {
  allowedPermissions,
  classifyTool,
  type ToolPermission,
} from "../mcp/policy";
import { fingerprintDefinition, type ToolDefinition } from "../mcp/fingerprint";
import type { OAuthStatusDTO } from "./oauth";

/**
 * Owner-scoped tool sources and tools (T077, FR-019–021, FR-029a).
 * ownerId is always the first filter. Source rows carry the encrypted auth header;
 * `toToolSourceDTO` is the only shape that leaves the server (FR-025).
 */
export type ToolSourceRow = typeof toolSources.$inferSelect;
export type ToolRow = typeof tools.$inferSelect;

export type ToolSourceDTO = {
  id: string;
  name: string;
  url: string;
  transport: "http" | "sse";
  status: ToolSourceRow["status"];
  lastError?: string;
  lastCheckedAt?: string;
  enabled: boolean;
  hasAuthHeader: boolean;
  authHeaderName?: string;
  /** 010 FR-001a: exactly one way to authenticate. */
  authMethod: ToolSourceRow["authMethod"];
  /** 010: the shared sign-in's status; null unless `authMethod` is "oauth" and connected once. */
  oauth: OAuthStatusDTO | null;
};

export type ToolDTO = {
  id: string;
  toolSourceId: string;
  name: string;
  description: string;
  kind: ToolRow["kind"];
  permission: ToolPermission;
  drifted: boolean;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean };
  /** Permissions the owner may choose for this tool, from the policy (R11). */
  allowedPermissions: ToolPermission[];
};

export function toToolSourceDTO(row: ToolSourceRow): ToolSourceDTO {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    transport: row.transport,
    status: row.status,
    ...(row.lastError ? { lastError: row.lastError } : {}),
    ...(row.lastCheckedAt
      ? { lastCheckedAt: row.lastCheckedAt.toISOString() }
      : {}),
    enabled: row.enabled,
    hasAuthHeader: !!row.authHeaderCiphertext,
    ...(row.authHeaderName ? { authHeaderName: row.authHeaderName } : {}),
    authMethod: row.authMethod,
    oauth: null,
  };
}

export function toToolDTO(row: ToolRow): ToolDTO {
  return {
    id: row.id,
    toolSourceId: row.toolSourceId,
    name: row.name,
    description: row.description,
    kind: row.kind,
    permission: row.permission,
    drifted: row.drifted,
    annotations: row.annotations,
    allowedPermissions: allowedPermissions(row.kind),
  };
}

export async function listToolSources(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select()
    .from(toolSources)
    .where(
      and(
        eq(toolSources.ownerId, ownerId),
        eq(toolSources.personaId, personaId),
      ),
    )
    .orderBy(asc(toolSources.createdAt));
}

export async function getToolSource(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(toolSources)
    .where(and(eq(toolSources.ownerId, ownerId), eq(toolSources.id, id)));
  return row ?? null;
}

export async function insertToolSource(
  db: Db,
  ownerId: string,
  input: {
    personaId: string;
    name: string;
    url: string;
    transport: "http" | "sse";
    authHeaderName?: string | null;
    authHeaderCiphertext?: Buffer | null;
  },
) {
  const [row] = await db
    .insert(toolSources)
    .values({
      id: randomUUID(),
      ownerId,
      personaId: input.personaId,
      name: input.name,
      url: input.url,
      transport: input.transport,
      authHeaderName: input.authHeaderName ?? null,
      authHeaderCiphertext: input.authHeaderCiphertext ?? null,
      authMethod: input.authHeaderCiphertext ? "header" : "none",
    })
    .returning();
  return row;
}

export async function updateToolSourceRow(
  db: Db,
  ownerId: string,
  id: string,
  patch: Partial<
    Pick<
      ToolSourceRow,
      | "name"
      | "url"
      | "transport"
      | "enabled"
      | "authHeaderName"
      | "authHeaderCiphertext"
      | "authMethod"
      | "oauthConnectionId"
      | "status"
      | "lastError"
      | "lastCheckedAt"
    >
  >,
) {
  const [row] = await db
    .update(toolSources)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(toolSources.ownerId, ownerId), eq(toolSources.id, id)))
    .returning();
  return row ?? null;
}

export async function deleteToolSource(db: Db, ownerId: string, id: string) {
  const rows = await db
    .delete(toolSources)
    .where(and(eq(toolSources.ownerId, ownerId), eq(toolSources.id, id)))
    .returning({ id: toolSources.id });
  return rows.length > 0;
}

export async function listToolsForSource(
  db: Db,
  ownerId: string,
  sourceId: string,
) {
  return db
    .select()
    .from(tools)
    .where(and(eq(tools.ownerId, ownerId), eq(tools.toolSourceId, sourceId)))
    .orderBy(asc(tools.name));
}

/** Tools and their sources for one persona (the chat route's allow-list input). */
export async function listPersonaTools(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  return db
    .select({ tool: tools, source: toolSources })
    .from(tools)
    .innerJoin(toolSources, eq(tools.toolSourceId, toolSources.id))
    .where(
      and(
        eq(tools.ownerId, ownerId),
        eq(toolSources.ownerId, ownerId),
        eq(toolSources.personaId, personaId),
      ),
    )
    .orderBy(asc(toolSources.createdAt), asc(tools.name));
}

export async function getToolWithSource(
  db: Db,
  ownerId: string,
  toolId: string,
) {
  const [row] = await db
    .select({ tool: tools, source: toolSources })
    .from(tools)
    .innerJoin(toolSources, eq(tools.toolSourceId, toolSources.id))
    .where(
      and(
        eq(tools.ownerId, ownerId),
        eq(toolSources.ownerId, ownerId),
        eq(tools.id, toolId),
      ),
    );
  return row ?? null;
}

export async function setToolPermissionRow(
  db: Db,
  ownerId: string,
  toolId: string,
  permission: ToolPermission,
) {
  const [row] = await db
    .update(tools)
    .set({ permission })
    .where(and(eq(tools.ownerId, ownerId), eq(tools.id, toolId)))
    .returning();
  return row ?? null;
}

/**
 * Reconciles stored tools with a fresh `tools/list` (T080):
 * - new tools are stored with their classification, permission `off`, and a baseline;
 * - a tool whose definition no longer matches its baseline is marked `drifted` and
 *   stops being exposed until the owner accepts the change (`acceptDrift`);
 * - tools the server no longer lists are removed.
 * Returns the stored tools after the sync.
 */
export async function syncTools(
  db: Db,
  ownerId: string,
  sourceId: string,
  defs: ToolDefinition[],
) {
  const existing = await listToolsForSource(db, ownerId, sourceId);
  const byName = new Map(existing.map((t) => [t.name, t]));
  const seen = new Set<string>();
  for (const def of defs) {
    seen.add(def.name);
    const fingerprint = fingerprintDefinition(def);
    const annotations = (def.annotations ?? {}) as ToolRow["annotations"];
    const row = byName.get(def.name);
    if (!row) {
      await db.insert(tools).values({
        id: randomUUID(),
        ownerId,
        toolSourceId: sourceId,
        name: def.name,
        description: def.description ?? "",
        annotations,
        kind: classifyTool(annotations),
        permission: "off",
        fingerprint,
        drifted: false,
      });
    } else if (row.fingerprint !== fingerprint && !row.drifted) {
      // Keep the reviewed description and kind; only flag the change.
      await db
        .update(tools)
        .set({ drifted: true })
        .where(and(eq(tools.ownerId, ownerId), eq(tools.id, row.id)));
    }
  }
  const removed = existing.filter((t) => !seen.has(t.name)).map((t) => t.id);
  if (removed.length)
    await db
      .delete(tools)
      .where(and(eq(tools.ownerId, ownerId), inArray(tools.id, removed)));
  return listToolsForSource(db, ownerId, sourceId);
}

/**
 * The owner accepts a changed definition: the new definition becomes the baseline,
 * the kind is re-derived, and a tool that is no longer `read` is switched off.
 */
export async function acceptDrift(
  db: Db,
  ownerId: string,
  toolId: string,
  def: ToolDefinition,
) {
  const annotations = (def.annotations ?? {}) as ToolRow["annotations"];
  const kind = classifyTool(annotations);
  const [row] = await db
    .update(tools)
    .set({
      description: def.description ?? "",
      annotations,
      kind,
      fingerprint: fingerprintDefinition(def),
      drifted: false,
      ...(kind === "read" ? {} : { permission: "off" as const }),
    })
    .where(and(eq(tools.ownerId, ownerId), eq(tools.id, toolId)))
    .returning();
  return row ?? null;
}

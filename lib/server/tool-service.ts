import "server-only";
import { z } from "zod";
import type { Db } from "./db/client";
import { encryptSecret } from "./crypto";
import { fail, ok, type ActionResult } from "./actions/result";
import {
  describeSourceError,
  ToolSourceUrlError,
  validateToolSourceUrl,
} from "./mcp/client";
import {
  completeSignIn,
  openSourceClient,
  releaseConnection,
  saveManualClient,
  signOutConnection,
  startSignIn,
  type CallbackResult,
  type StartResult,
} from "./mcp/oauth/sign-in";
import type { RevokeOutcome } from "./mcp/oauth/revoke";
import { discoverResource } from "./mcp/oauth/metadata";
import { MAX_SCOPE_LENGTH, MAX_SCOPES } from "./mcp/oauth/scopes";
import { canonicalResource, SignInNeededError } from "./mcp/oauth/resource";
import { permissionError, type ToolPermission } from "./mcp/policy";
import type { ToolDefinition } from "./mcp/fingerprint";
import { getPersona } from "./repos/personas";
import {
  acceptDrift,
  deleteToolSource,
  getToolSource,
  getToolWithSource,
  insertToolSource,
  listToolSources,
  listToolsForSource,
  setToolPermissionRow,
  syncTools,
  toToolDTO,
  toToolSourceDTO,
  updateToolSourceRow,
  type ToolDTO,
  type ToolSourceDTO,
  type ToolSourceRow,
} from "./repos/tools";
import {
  attachSource,
  findConnectionByResource,
  getConnection,
  oauthStatusFor,
  sourcesUsingConnection,
} from "./repos/oauth";

/**
 * Tool source and permission operations (T081, contracts/server-actions.md › Tool
 * sources). Every function takes the owner id from `withOwner`. Results are DTOs only:
 * the auth header value is encrypted on the way in and never returned (FR-025).
 */
const FORBIDDEN_HEADERS = new Set([
  "host",
  "content-length",
  "content-type",
  "transfer-encoding",
  "connection",
  "cookie",
  "accept",
]);
const headerName = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/, "Use a valid header name")
  .refine(
    (h) => !FORBIDDEN_HEADERS.has(h.toLowerCase()),
    "This header can't be set",
  );
const headerValue = z
  .string()
  .min(1)
  .max(4096)
  .refine((v) => !/[\r\n]/.test(v), "The value can't contain line breaks");

const addSchema = z.object({
  personaId: z.string().min(1),
  name: z.string().trim().min(1).max(60),
  url: z.string().trim().min(1).max(2000),
  transport: z.enum(["http", "sse"]).default("http"),
  authHeaderName: headerName.optional(),
  authHeaderValue: headerValue.optional(),
});

export type ToolSourceWithTools = ToolSourceDTO & { tools: ToolDTO[] };

async function urlOrFail(url: string): Promise<ActionResult<never> | null> {
  try {
    await validateToolSourceUrl(url);
    return null;
  } catch (e) {
    return fail(
      "invalid_input",
      e instanceof ToolSourceUrlError ? e.message : "Invalid URL",
    );
  }
}

export async function addToolSource(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success)
    return fail(
      "invalid_input",
      "Check the tool source fields",
      parsed.error.issues,
    );
  const v = parsed.data;
  if (!!v.authHeaderName !== !!v.authHeaderValue)
    return fail(
      "invalid_input",
      "Give both the header name and its value, or neither",
    );
  const bad = await urlOrFail(v.url);
  if (bad) return bad;
  if (!(await getPersona(db, ownerId, v.personaId)))
    return fail("not_found", "Persona not found");
  const row = await insertToolSource(db, ownerId, {
    personaId: v.personaId,
    name: v.name,
    url: v.url,
    transport: v.transport,
    authHeaderName: v.authHeaderName ?? null,
    authHeaderCiphertext: v.authHeaderValue
      ? encryptSecret(v.authHeaderValue)
      : null,
  });
  return ok({ id: row.id });
}

const updateSchema = z.object({
  id: z.string().min(1),
  patch: z.object({
    name: z.string().trim().min(1).max(60).optional(),
    url: z.string().trim().min(1).max(2000).optional(),
    transport: z.enum(["http", "sse"]).optional(),
    enabled: z.boolean().optional(),
    authHeaderName: headerName.optional(),
    /** `null` clears the stored secret. */
    authHeaderValue: headerValue.nullable().optional(),
  }),
});

export async function updateToolSource(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success)
    return fail(
      "invalid_input",
      "Check the tool source fields",
      parsed.error.issues,
    );
  const { id, patch } = parsed.data;
  const current = await getToolSource(db, ownerId, id);
  if (!current) return fail("not_found", "Tool source not found");
  if (patch.url) {
    const bad = await urlOrFail(patch.url);
    if (bad) return bad;
  }
  const next: Parameters<typeof updateToolSourceRow>[3] = {};
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.enabled !== undefined) next.enabled = patch.enabled;
  if (patch.transport !== undefined) next.transport = patch.transport;
  const connectionChanged =
    (patch.url !== undefined && patch.url !== current.url) ||
    (patch.transport !== undefined && patch.transport !== current.transport) ||
    patch.authHeaderValue !== undefined ||
    patch.authHeaderName !== undefined;
  if (patch.url !== undefined) next.url = patch.url;
  if (patch.authHeaderValue === null) {
    next.authHeaderName = null;
    next.authHeaderCiphertext = null;
    if (current.authMethod === "header") next.authMethod = "none";
  } else if (patch.authHeaderValue !== undefined) {
    const name = patch.authHeaderName ?? current.authHeaderName;
    if (!name) return fail("invalid_input", "Give the header name too");
    // 010 FR-001a: setting a header token switches the source to header auth.
    next.authHeaderName = name;
    next.authHeaderCiphertext = encryptSecret(patch.authHeaderValue);
    next.authMethod = "header";
    next.oauthConnectionId = null;
  } else if (patch.authHeaderName !== undefined) {
    if (!current.authHeaderCiphertext)
      return fail("invalid_input", "Give the header value too");
    next.authHeaderName = patch.authHeaderName;
  }
  // A new endpoint or credential must be tested again before it is trusted.
  if (connectionChanged) {
    next.status = "untested";
    next.lastError = null;
  }
  await updateToolSourceRow(db, ownerId, id, next);
  if (current.oauthConnectionId && next.oauthConnectionId === null)
    await releaseConnection(db, ownerId, current.oauthConnectionId);
  return ok({ id });
}

const authMethodSchema = z.discriminatedUnion("method", [
  z.object({
    toolSourceId: z.string().min(1),
    method: z.literal("header"),
    header: z.object({ name: headerName, value: headerValue }),
  }),
  z.object({
    toolSourceId: z.string().min(1),
    method: z.enum(["oauth", "none"]),
  }),
]);

/**
 * 010 FR-001a: switches how a source authenticates. The old credential is deleted in
 * the same statement; switching away from a sign-in releases it when no other source
 * uses it. A changed method must be tested (or signed in) again.
 */
export async function setToolSourceAuthMethod(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ source: ToolSourceDTO }>> {
  const parsed = authMethodSchema.safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "Choose how this source signs in");
  const v = parsed.data;
  const current = await getToolSource(db, ownerId, v.toolSourceId);
  if (!current) return fail("not_found", "Tool source not found");
  const next: Parameters<typeof updateToolSourceRow>[3] = {
    authMethod: v.method,
    authHeaderName: v.method === "header" ? v.header.name : null,
    authHeaderCiphertext:
      v.method === "header" ? encryptSecret(v.header.value) : null,
    oauthConnectionId:
      v.method === "oauth" && current.authMethod === "oauth"
        ? current.oauthConnectionId
        : null,
  };
  if (v.method !== current.authMethod || v.method === "header") {
    next.status = "untested";
    next.lastError = null;
  }
  const row = await updateToolSourceRow(db, ownerId, current.id, next);
  if (
    current.oauthConnectionId &&
    current.oauthConnectionId !== next.oauthConnectionId
  )
    await releaseConnection(db, ownerId, current.oauthConnectionId);
  return ok({ source: toToolSourceDTO(row!) });
}

async function listDefinitions(
  db: Db,
  ownerId: string,
  source: ToolSourceRow,
): Promise<ToolDefinition[]> {
  const client = await openSourceClient(db, ownerId, source);
  try {
    const { tools } = await client.listTools();
    return tools as ToolDefinition[];
  } finally {
    await client.close().catch(() => {});
  }
}

/** Connects, lists tools, stores them (new ones off) and flags drift (T080). */
export async function testToolSource(
  db: Db,
  ownerId: string,
  input: { id: string },
): Promise<
  ActionResult<{
    status: "connected" | "error" | "drifted" | "needs_sign_in";
    tools: ToolDTO[];
    error?: string;
  }>
> {
  const source = await getToolSource(db, ownerId, input.id);
  if (!source) return fail("not_found", "Tool source not found");
  let defs: ToolDefinition[];
  try {
    defs = await listDefinitions(db, ownerId, source);
  } catch (e) {
    const signIn = await signInNeeded(db, ownerId, source, e);
    if (signIn === "attached") return testToolSource(db, ownerId, input);
    if (signIn) {
      await updateToolSourceRow(db, ownerId, source.id, {
        ...(source.authMethod === "none" ? { authMethod: "oauth" } : {}),
        status: "needs_sign_in",
        lastError: signIn,
        lastCheckedAt: new Date(),
      });
      const tools = (await listToolsForSource(db, ownerId, source.id)).map(
        toToolDTO,
      );
      return ok({ status: "needs_sign_in", tools, error: signIn });
    }
    const error = describeSourceError(e);
    await updateToolSourceRow(db, ownerId, source.id, {
      status: "error",
      lastError: error,
      lastCheckedAt: new Date(),
    });
    const tools = (await listToolsForSource(db, ownerId, source.id)).map(
      toToolDTO,
    );
    return ok({ status: "error", tools, error });
  }
  const stored = await syncTools(db, ownerId, source.id, defs);
  const status = stored.some((t) => t.drifted) ? "drifted" : "connected";
  await updateToolSourceRow(db, ownerId, source.id, {
    status,
    lastError: null,
    lastCheckedAt: new Date(),
  });
  return ok({ status, tools: stored.map(toToolDTO) });
}

const permissionSchema = z.object({
  toolId: z.string().min(1),
  permission: z.enum(["auto", "approval", "off"]),
});

export async function setToolPermission(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ toolId: string; permission: ToolPermission }>> {
  const parsed = permissionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a permission");
  const { toolId, permission } = parsed.data;
  const found = await getToolWithSource(db, ownerId, toolId);
  if (!found) return fail("not_found", "Tool not found");
  const refused = permissionError(found.tool.kind, permission);
  if (refused) return fail("invalid_input", refused);
  if (permission !== "off" && found.tool.drifted)
    return fail(
      "invalid_input",
      "This tool changed. Review the change before enabling it.",
    );
  await setToolPermissionRow(db, ownerId, toolId, permission);
  return ok({ toolId, permission });
}

/** The owner re-reviews a changed tool: the live definition becomes the baseline. */
export async function acceptToolDrift(
  db: Db,
  ownerId: string,
  input: { toolId: string },
): Promise<ActionResult<{ toolId: string; tool: ToolDTO }>> {
  const found = await getToolWithSource(db, ownerId, input.toolId);
  if (!found) return fail("not_found", "Tool not found");
  let defs: ToolDefinition[];
  try {
    defs = await listDefinitions(db, ownerId, found.source);
  } catch (e) {
    return fail("tool_source_unreachable", describeSourceError(e));
  }
  const def = defs.find((d) => d.name === found.tool.name);
  if (!def) return fail("not_found", "The server no longer offers this tool");
  const row = await acceptDrift(db, ownerId, found.tool.id, def);
  const remaining = (
    await listToolsForSource(db, ownerId, found.source.id)
  ).some((t) => t.drifted);
  if (!remaining && found.source.status === "drifted")
    await updateToolSourceRow(db, ownerId, found.source.id, {
      status: "connected",
    });
  return ok({ toolId: found.tool.id, tool: toToolDTO(row!) });
}

export async function removeToolSource(
  db: Db,
  ownerId: string,
  input: { id: string },
): Promise<ActionResult<{ id: string; revoked?: RevokeOutcome }>> {
  const current = await getToolSource(db, ownerId, input.id);
  if (!current || !(await deleteToolSource(db, ownerId, input.id)))
    return fail("not_found", "Tool source not found");
  const revoked = current.oauthConnectionId
    ? await releaseConnection(db, ownerId, current.oauthConnectionId)
    : null;
  return ok({ id: input.id, ...(revoked ? { revoked } : {}) });
}

export async function listToolSourcesWithTools(
  db: Db,
  ownerId: string,
  personaId: string,
): Promise<ToolSourceWithTools[]> {
  const sources = await listToolSources(db, ownerId, personaId);
  const oauth = await oauthStatusFor(
    db,
    ownerId,
    sources.flatMap((s) => (s.oauthConnectionId ? [s.oauthConnectionId] : [])),
  );
  return Promise.all(
    sources.map(async (s) => ({
      ...toToolSourceDTO(s),
      oauth: s.oauthConnectionId
        ? (oauth.get(s.oauthConnectionId) ?? null)
        : null,
      tools: (await listToolsForSource(db, ownerId, s.id)).map(toToolDTO),
    })),
  );
}

const isUnauthorized = (e: unknown) =>
  (e as { statusCode?: number })?.statusCode === 401 ||
  (e instanceof Error &&
    (e.name === "UnauthorizedError" ||
      /\b401\b|unauthori[sz]ed/i.test(e.message)));

/**
 * 010 research R12: decides whether a failed connection means "sign in". Returns
 * "attached" when an existing sign-in for the same server was attached (FR-018), a
 * message when the owner needs to sign in, or null for an ordinary failure.
 */
async function signInNeeded(
  db: Db,
  ownerId: string,
  source: ToolSourceRow,
  e: unknown,
): Promise<"attached" | string | null> {
  if (e instanceof SignInNeededError) return e.message;
  if (source.authMethod !== "none" || !isUnauthorized(e)) return null;
  const resource = await discoverResource(source.url).catch(() => null);
  if (!resource?.authorization_servers?.length) return null;
  let resourceUrl: string;
  try {
    resourceUrl = canonicalResource(source.url, resource);
  } catch {
    return null;
  }
  const existing = await findConnectionByResource(db, ownerId, resourceUrl);
  if (existing?.status === "connected") {
    await attachSource(db, ownerId, source.id, existing.id);
    return "attached";
  }
  return "This server needs you to sign in";
}

/** Scopes the owner chose for a sign-in (006 live check, L1); checked against the server's list. */
const scopesSchema = z
  .array(z.string().min(1).max(MAX_SCOPE_LENGTH))
  .max(MAX_SCOPES)
  .optional();

/**
 * Starts an OAuth sign-in (010 US1). When an existing sign-in for the same server was
 * attached instead, the source's tools are listed right away (all start "Off").
 */
export async function startOAuthSignIn(
  db: Db,
  ownerId: string,
  sessionId: string,
  input: unknown,
): Promise<ActionResult<StartResult>> {
  const parsed = z
    .object({ toolSourceId: z.string().min(1), scopes: scopesSchema })
    .safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "Choose a tool source and its access");
  const r = await startSignIn(
    db,
    ownerId,
    sessionId,
    parsed.data.toolSourceId,
    {},
    parsed.data.scopes,
  );
  if (r.ok && r.data.kind === "connected")
    await testToolSource(db, ownerId, { id: parsed.data.toolSourceId });
  return r;
}

/** Completes the callback, then lists the source's tools (all start "Off", FR-007). */
export async function completeOAuthSignIn(
  db: Db,
  ownerId: string,
  sessionId: string,
  query: Parameters<typeof completeSignIn>[3],
): Promise<CallbackResult> {
  const result = await completeSignIn(db, ownerId, sessionId, query);
  if (result.outcome === "connected" && result.sourceId)
    await testToolSource(db, ownerId, { id: result.sourceId });
  return result;
}

const connectionSchema = z.object({ connectionId: z.string().min(1) });

/** 010 US3: the personas a sign-out will disconnect, for the confirm dialog (FR-018). */
export async function oauthSignOutImpact(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ personas: { id: string; name: string }[] }>> {
  const parsed = connectionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a sign-in");
  if (!(await getConnection(db, ownerId, parsed.data.connectionId)))
    return fail("not_found", "Sign-in not found");
  const users = await sourcesUsingConnection(
    db,
    ownerId,
    parsed.data.connectionId,
  );
  const personas = new Map(users.map((u) => [u.personaId, u.personaName]));
  return ok({
    personas: [...personas].map(([id, name]) => ({ id, name })),
  });
}

/**
 * 010 US3, FR-012: signs out. Tokens are deleted in every case; `revoked` says whether
 * the provider confirmed revocation ("yes"), doesn't offer it, or didn't answer.
 */
export async function signOutOAuth(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ revoked: RevokeOutcome }>> {
  const parsed = connectionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Choose a sign-in");
  const revoked = await signOutConnection(
    db,
    ownerId,
    parsed.data.connectionId,
  );
  if (!revoked) return fail("not_found", "Sign-in not found");
  return ok({ revoked });
}

const manualClientSchema = z.object({
  toolSourceId: z.string().min(1),
  clientId: z.string().trim().min(1).max(255),
  clientSecret: z
    .string()
    .max(1024)
    .refine((v) => !/[\r\n]/.test(v), "The secret can't contain line breaks")
    .optional(),
  scopes: scopesSchema,
});

/** 010 US4: an owner-entered client, then the sign-in. The secret never comes back. */
export async function saveOAuthClient(
  db: Db,
  ownerId: string,
  sessionId: string,
  input: unknown,
): Promise<ActionResult<StartResult>> {
  const parsed = manualClientSchema.safeParse(input);
  if (!parsed.success)
    return fail(
      "invalid_input",
      "Enter the client ID (and the secret, if the provider gave you one)",
    );
  const { clientSecret, ...rest } = parsed.data;
  return saveManualClient(db, ownerId, sessionId, {
    ...rest,
    ...(clientSecret ? { clientSecret } : {}),
  });
}

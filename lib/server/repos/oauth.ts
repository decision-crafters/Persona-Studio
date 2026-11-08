import "server-only";
import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "../db/client";
import {
  oauthClients,
  oauthConnections,
  oauthPendingSignIns,
  personas,
  toolSources,
  type OAuthServerInfo,
} from "../db/schema";

/**
 * Owner-scoped OAuth rows (010 data-model.md; 009 S6). ownerId is always the first
 * filter. Ciphertext columns are read here only to connect or rotate; the only shape
 * that leaves the server is `OAuthStatusDTO` (010 FR-014).
 */
export type OAuthConnectionRow = typeof oauthConnections.$inferSelect;
export type OAuthClientRow = typeof oauthClients.$inferSelect;

export type OAuthStatusDTO = {
  connectionId: string;
  provider: string;
  status: OAuthConnectionRow["status"];
  scopes: string[];
  /** Personas whose tool sources share this sign-in (010 FR-018). */
  personas: { id: string; name: string }[];
  /** Manual clients only; the secret itself is never returned (US4). */
  hasClientSecret: boolean;
};

export async function getConnection(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(oauthConnections)
    .where(
      and(eq(oauthConnections.ownerId, ownerId), eq(oauthConnections.id, id)),
    );
  return row ?? null;
}

/** The tool sources (and their personas) that use a sign-in. */
export async function sourcesUsingConnection(
  db: Db,
  ownerId: string,
  connectionId: string,
) {
  return db
    .select({
      sourceId: toolSources.id,
      personaId: personas.id,
      personaName: personas.name,
    })
    .from(toolSources)
    .innerJoin(personas, eq(toolSources.personaId, personas.id))
    .where(
      and(
        eq(toolSources.ownerId, ownerId),
        eq(personas.ownerId, ownerId),
        eq(toolSources.oauthConnectionId, connectionId),
      ),
    )
    .orderBy(asc(personas.name));
}

/**
 * Deletes a sign-in only when no tool source references it any more (research R8).
 * Returns the deleted row (so the caller can revoke its tokens first, US3), or null.
 * Atomic: the reference check and the delete are one statement.
 */
export async function deleteConnectionIfUnreferenced(
  db: Db,
  ownerId: string,
  connectionId: string,
) {
  const [row] = await db
    .delete(oauthConnections)
    .where(
      and(
        eq(oauthConnections.ownerId, ownerId),
        eq(oauthConnections.id, connectionId),
        notExists(
          db
            .select({ id: toolSources.id })
            .from(toolSources)
            .where(
              and(
                eq(toolSources.ownerId, ownerId),
                eq(toolSources.oauthConnectionId, connectionId),
              ),
            ),
        ),
      ),
    )
    .returning();
  return row ?? null;
}

/** Status DTOs for the given sign-ins, keyed by connection id. */
export async function oauthStatusFor(
  db: Db,
  ownerId: string,
  connectionIds: string[],
): Promise<Map<string, OAuthStatusDTO>> {
  const out = new Map<string, OAuthStatusDTO>();
  if (!connectionIds.length) return out;
  const rows = await db
    .select({ connection: oauthConnections, client: oauthClients })
    .from(oauthConnections)
    .leftJoin(
      oauthClients,
      and(
        eq(oauthClients.id, oauthConnections.oauthClientId),
        eq(oauthClients.ownerId, ownerId),
      ),
    )
    .where(
      and(
        eq(oauthConnections.ownerId, ownerId),
        inArray(oauthConnections.id, connectionIds),
      ),
    );
  for (const { connection, client } of rows) {
    const users = await sourcesUsingConnection(db, ownerId, connection.id);
    const seen = new Map<string, string>();
    for (const u of users) seen.set(u.personaId, u.personaName);
    out.set(connection.id, {
      connectionId: connection.id,
      provider: connection.providerName,
      status: connection.status,
      scopes: connection.scopes.split(/\s+/).filter(Boolean),
      personas: [...seen].map(([id, name]) => ({ id, name })),
      hasClientSecret:
        client?.registration === "manual" && !!client.clientSecretCiphertext,
    });
  }
  return out;
}

// --- Clients ---

export async function findClient(
  db: Db,
  ownerId: string,
  issuer: string,
  redirectUri: string,
) {
  const [row] = await db
    .select()
    .from(oauthClients)
    .where(
      and(
        eq(oauthClients.ownerId, ownerId),
        eq(oauthClients.issuer, issuer),
        eq(oauthClients.redirectUri, redirectUri),
      ),
    );
  return row ?? null;
}

export async function getClient(db: Db, ownerId: string, id: string) {
  const [row] = await db
    .select()
    .from(oauthClients)
    .where(and(eq(oauthClients.ownerId, ownerId), eq(oauthClients.id, id)));
  return row ?? null;
}

/** Stores (or replaces) the registration for (owner, issuer, redirect URI). */
export async function saveClient(
  db: Db,
  ownerId: string,
  input: {
    issuer: string;
    redirectUri: string;
    clientId: string;
    clientSecretCiphertext: Buffer | null;
    clientSecretExpiresAt: Date | null;
    registration: "dynamic" | "manual";
    serverInfo: OAuthServerInfo;
  },
) {
  const [row] = await db
    .insert(oauthClients)
    .values({ id: randomUUID(), ownerId, ...input })
    .onConflictDoUpdate({
      target: [
        oauthClients.ownerId,
        oauthClients.issuer,
        oauthClients.redirectUri,
      ],
      set: {
        clientId: input.clientId,
        clientSecretCiphertext: input.clientSecretCiphertext,
        clientSecretExpiresAt: input.clientSecretExpiresAt,
        registration: input.registration,
        serverInfo: input.serverInfo,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

// --- Connections ---

export async function findConnectionByResource(
  db: Db,
  ownerId: string,
  resourceUrl: string,
) {
  const [row] = await db
    .select()
    .from(oauthConnections)
    .where(
      and(
        eq(oauthConnections.ownerId, ownerId),
        eq(oauthConnections.resourceUrl, resourceUrl),
      ),
    );
  return row ?? null;
}

/** Stores a successful sign-in's encrypted tokens (callback): connected, version + 1. */
export async function saveConnectedTokens(
  db: Db,
  ownerId: string,
  input: {
    resourceUrl: string;
    issuer: string;
    oauthClientId: string;
    providerName: string;
    scopes: string;
    accessTokenCiphertext: Buffer;
    refreshTokenCiphertext: Buffer | null;
    tokenType: string | null;
    expiresAt: Date | null;
  },
) {
  const values = {
    ...input,
    status: "connected" as const,
    lastError: null,
    refreshLeaseUntil: null,
  };
  const [row] = await db
    .insert(oauthConnections)
    .values({ id: randomUUID(), ownerId, version: 1, ...values })
    .onConflictDoUpdate({
      target: [oauthConnections.ownerId, oauthConnections.resourceUrl],
      set: {
        ...values,
        version: sql`${oauthConnections.version} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

/**
 * Leaves "connected": deletes the tokens (checks in the schema enforce it). With
 * `expectVersion`, only if nothing else (a sign-out, another renewal) changed the row
 * since that version was read.
 */
export async function disconnect(
  db: Db,
  ownerId: string,
  id: string,
  status: "not_connected" | "reconnect_needed",
  lastError: string | null = null,
  expectVersion?: number,
) {
  const [row] = await db
    .update(oauthConnections)
    .set({
      status,
      lastError,
      accessTokenCiphertext: null,
      refreshTokenCiphertext: null,
      expiresAt: null,
      refreshLeaseUntil: null,
      version: sql`${oauthConnections.version} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(oauthConnections.ownerId, ownerId),
        eq(oauthConnections.id, id),
        ...(expectVersion === undefined
          ? []
          : [eq(oauthConnections.version, expectVersion)]),
      ),
    )
    .returning();
  return row ?? null;
}

/** Points a source at a sign-in (auth method "oauth", header credential cleared). */
export async function attachSource(
  db: Db,
  ownerId: string,
  sourceId: string,
  connectionId: string,
) {
  await db
    .update(toolSources)
    .set({
      authMethod: "oauth",
      oauthConnectionId: connectionId,
      authHeaderName: null,
      authHeaderCiphertext: null,
      updatedAt: new Date(),
    })
    .where(and(eq(toolSources.ownerId, ownerId), eq(toolSources.id, sourceId)));
}

// --- Pending sign-ins (research R5) ---

/** Deletes this owner's expired rows, and unused rows for the same resource (stale tabs). */
export async function clearPending(
  db: Db,
  ownerId: string,
  resourceUrl: string,
) {
  await db
    .delete(oauthPendingSignIns)
    .where(
      and(
        eq(oauthPendingSignIns.ownerId, ownerId),
        or(
          lt(oauthPendingSignIns.expiresAt, new Date()),
          and(
            eq(oauthPendingSignIns.resourceUrl, resourceUrl),
            isNull(oauthPendingSignIns.usedAt),
          ),
        ),
      ),
    );
}

export async function insertPending(
  db: Db,
  ownerId: string,
  input: {
    stateHash: string;
    sessionHash: string;
    resourceUrl: string;
    toolSourceId: string;
    oauthClientId: string;
    codeVerifierCiphertext: Buffer;
    issuer: string;
    now: Date;
    ttlMs: number;
  },
) {
  const { now, ttlMs, ...rest } = input;
  await db.insert(oauthPendingSignIns).values({
    ...rest,
    ownerId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + ttlMs),
  });
}

/**
 * Claims a pending sign-in exactly once (FR-004, FR-005; threat-model T1, T2): the state
 * hash, this owner and this session, unused and unexpired. One conditional update, so
 * of two callbacks with the same state only one can win.
 */
export async function claimPending(
  db: Db,
  ownerId: string,
  stateHash: string,
  sessionHash: string,
) {
  const [row] = await db
    .update(oauthPendingSignIns)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(oauthPendingSignIns.ownerId, ownerId),
        eq(oauthPendingSignIns.stateHash, stateHash),
        eq(oauthPendingSignIns.sessionHash, sessionHash),
        isNull(oauthPendingSignIns.usedAt),
        gt(oauthPendingSignIns.expiresAt, new Date()),
      ),
    )
    .returning();
  return row ?? null;
}

// --- Renewal lease (research R9, threat-model T6) ---

/**
 * Takes the renewal lease for a connected sign-in: only one caller at a time may use
 * the refresh token, so a provider that rotates refresh tokens never sees one twice.
 * Returns the row when this caller won, or null when someone else holds the lease.
 */
export async function takeRenewalLease(
  db: Db,
  ownerId: string,
  id: string,
  leaseMs: number,
) {
  const now = new Date();
  const [row] = await db
    .update(oauthConnections)
    .set({ refreshLeaseUntil: new Date(now.getTime() + leaseMs) })
    .where(
      and(
        eq(oauthConnections.ownerId, ownerId),
        eq(oauthConnections.id, id),
        eq(oauthConnections.status, "connected"),
        or(
          isNull(oauthConnections.refreshLeaseUntil),
          lt(oauthConnections.refreshLeaseUntil, now),
        ),
      ),
    )
    .returning();
  return row ?? null;
}

/**
 * Stores renewed tokens and clears the lease (version + 1), only while the sign-in is
 * still connected at the version the lease was taken on (owner review of #41, T7): a
 * sign-out during the refresh must not bring tokens back. Returns null when nothing
 * matched; the caller then revokes the new tokens.
 */
export async function saveRenewedTokens(
  db: Db,
  ownerId: string,
  id: string,
  expectVersion: number,
  columns: {
    scopes?: string;
    accessTokenCiphertext: Buffer;
    refreshTokenCiphertext: Buffer | null;
    tokenType: string | null;
    expiresAt: Date | null;
  },
) {
  const [row] = await db
    .update(oauthConnections)
    .set({
      ...columns,
      status: "connected",
      lastError: null,
      refreshLeaseUntil: null,
      version: sql`${oauthConnections.version} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(oauthConnections.ownerId, ownerId),
        eq(oauthConnections.id, id),
        eq(oauthConnections.status, "connected"),
        eq(oauthConnections.version, expectVersion),
      ),
    )
    .returning();
  return row ?? null;
}

/** Gives up a renewal lease without changing the tokens (a transient failure). */
export async function releaseRenewalLease(
  db: Db,
  ownerId: string,
  id: string,
  expectVersion: number,
) {
  await db
    .update(oauthConnections)
    .set({ refreshLeaseUntil: null })
    .where(
      and(
        eq(oauthConnections.ownerId, ownerId),
        eq(oauthConnections.id, id),
        eq(oauthConnections.version, expectVersion),
      ),
    );
}

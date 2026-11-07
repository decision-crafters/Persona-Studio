import "server-only";
import { and, asc, eq, inArray, notExists } from "drizzle-orm";
import type { Db } from "../db/client";
import {
  oauthClients,
  oauthConnections,
  personas,
  toolSources,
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

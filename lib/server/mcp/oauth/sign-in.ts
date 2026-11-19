import "server-only";
import { createHash } from "node:crypto";
import { auth, type MCPClient, type OAuthTokens } from "@ai-sdk/mcp";
import { and, eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { oauthConnections } from "../../db/schema";
import { decryptSecret, encryptSecret } from "../../crypto";
import { fail, ok, type ActionResult } from "../../actions/result";
import { logError } from "../../log";
import { consumeRateLimit, rateLimitMessage } from "../../rate-limit";
import {
  attachSource,
  claimPending,
  clearPending,
  deleteConnectionIfUnreferenced,
  disconnect,
  findClient,
  findConnectionByResource,
  getClient,
  getConnection,
  insertPending,
  saveClient,
  saveConnectedTokens,
  releaseRenewalLease,
  saveRenewedTokens,
  takeRenewalLease,
  type OAuthClientRow,
  type OAuthConnectionRow,
} from "../../repos/oauth";
import {
  getToolSource,
  updateToolSourceRow,
  type ToolSourceRow,
} from "../../repos/tools";
import {
  loopbackToolSourcesAllowed,
  openMcpClient,
  type ToolSourceConnection,
} from "../client";
import { redirectUri } from "./app-origin";
import { DiscoveryError, discoverResource, discoverServer } from "./metadata";
import {
  oauthFetchOptions,
  validateAuthorizationServer,
  type OAuthOutboundOptions,
} from "./outbound";
import { PersonaOAuthProvider, type StoredClient } from "./provider";
import { revokeTokens, type RevokeOutcome } from "./revoke";
import { narrowestScopes } from "./scopes";
import {
  assertIssuerListed,
  canonicalResource,
  checkAuthorizationUrl,
  OAuthRefusedError,
  SignInNeededError,
} from "./resource";
import { deploymentClientFor } from "./deployment-client";

/**
 * The OAuth sign-in flow for tool sources (010 US1; contracts/oauth-flow.md).
 *
 * - Start: discover the resource and its listed authorization server (FR-002), register
 *   or reuse a client, and record a pending sign-in whose state is stored hashed, bound
 *   to the owner's session, single-use and expiring in 10 minutes (FR-004, research R5).
 * - Callback: claim the pending row once, check `iss`, exchange the code, and only then
 *   store the encrypted tokens (FR-005, FR-013). Nothing partial is stored on failure.
 * - Use: open an MCP client whose transport attaches the access token (never a header,
 *   never the prompt).
 *
 * Every request goes through the 009 guarded outbound fetch (FR-015).
 */
export const PENDING_TTL_MS = 10 * 60_000;

export const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

function storedClient(row: OAuthClientRow): StoredClient {
  return {
    clientId: row.clientId,
    ...(row.clientSecretCiphertext
      ? {
          clientSecret: decryptSecret(Buffer.from(row.clientSecretCiphertext)),
        }
      : {}),
    serverInfo: row.serverInfo,
  };
}

export type StartResult =
  | { kind: "redirect"; url: string }
  | { kind: "connected"; connectionId: string }
  | { kind: "needs_client"; redirectUri: string; provider: string }
  /** The server offers more than one scope: the owner chooses before signing in. */
  | { kind: "choose_scopes"; advertised: string[]; suggested: string[] };

function refused(e: unknown): ActionResult<never> | null {
  if (e instanceof OAuthRefusedError) return fail("invalid_input", e.message);
  return null;
}

export async function startSignIn(
  db: Db,
  ownerId: string,
  sessionId: string,
  toolSourceId: string,
  outbound: OAuthOutboundOptions = {},
  /** The scopes the owner chose; each must be one the server lists. */
  chosenScopes?: readonly string[],
): Promise<ActionResult<StartResult>> {
  const source = await getToolSource(db, ownerId, toolSourceId);
  if (!source) return fail("not_found", "Tool source not found");
  if (source.authMethod === "header")
    return fail(
      "invalid_input",
      "This source uses a header token. Switch it to OAuth sign-in first.",
    );
  const limit = await consumeRateLimit(db, ownerId, "oauth_sign_in");
  if (!limit.ok)
    return fail(
      "rate_limited",
      rateLimitMessage("oauth_sign_in", limit.retryAfterSeconds),
    );

  const { fetchFn, validateAuthorizationServerURL } =
    oauthFetchOptions(outbound);
  try {
    const resource = await discoverResource(source.url, outbound);
    if (!resource?.authorization_servers?.length)
      return fail(
        "tool_source_unreachable",
        "This server doesn't offer an OAuth sign-in",
      );
    const resourceUrl = canonicalResource(source.url, resource);

    // FR-018: one sign-in per MCP server, shared by every persona's source.
    const existing = await findConnectionByResource(db, ownerId, resourceUrl);
    if (existing?.status === "connected") {
      await attachSource(db, ownerId, source.id, existing.id);
      return ok({ kind: "connected", connectionId: existing.id });
    }

    // 006 live check (L1): request only what the owner chose, never every listed scope.
    const advertised = [...new Set(resource.scopes_supported ?? [])];
    let scope: string | undefined;
    if (chosenScopes) {
      const chosen = [...new Set(chosenScopes)];
      if (!chosen.length || chosen.some((s) => !advertised.includes(s)))
        return fail(
          "invalid_input",
          "Choose access from the list this server offers",
        );
      scope = chosen.join(" ");
    } else if (advertised.length > 1) {
      return ok({
        kind: "choose_scopes",
        advertised,
        suggested: narrowestScopes(advertised),
      });
    } else if (advertised.length === 1) {
      scope = advertised[0];
    }

    const issuer = resource.authorization_servers[0];
    assertIssuerListed(issuer, resource);
    await validateAuthorizationServer(issuer, outbound).catch((e) => {
      throw new OAuthRefusedError(
        e instanceof Error ? e.message : "That sign-in server is not allowed",
      );
    });
    const serverInfo = await discoverServer(issuer, outbound);
    const redirect = redirectUri();
    let client = await findClient(db, ownerId, serverInfo.issuer, redirect);
    // A client the deployment holds for this issuer wins over a stored one that differs
    // (it was changed in the environment, or the owner had entered one by hand).
    const deployment = deploymentClientFor(serverInfo.issuer);
    if (
      deployment &&
      (!client ||
        client.clientId !== deployment.clientId ||
        storedClient(client).clientSecret !== deployment.clientSecret)
    )
      client = await saveClient(db, ownerId, {
        issuer: serverInfo.issuer,
        redirectUri: redirect,
        clientId: deployment.clientId,
        clientSecretCiphertext: deployment.clientSecret
          ? encryptSecret(deployment.clientSecret)
          : null,
        clientSecretExpiresAt: null,
        registration: "manual",
        serverInfo,
      });
    if (!client && !serverInfo.registrationEndpoint)
      return ok({
        kind: "needs_client",
        redirectUri: redirect,
        provider: new URL(serverInfo.issuer).host,
      });

    const provider = new PersonaOAuthProvider({
      redirectUri: redirect,
      client: client ? storedClient(client) : undefined,
      serverInfo,
      hooks: { validateAuthorizationServerURL },
    });
    let result: string;
    try {
      result = await auth(provider, {
        serverUrl: source.url,
        ...(scope ? { scope } : {}),
        fetchFn,
      });
    } catch (e) {
      logError("oauth", e, { step: "start" });
      // Registration refused or unavailable: the owner can enter a client (US4).
      if (!client && !provider.savedClient)
        return ok({
          kind: "needs_client",
          redirectUri: redirect,
          provider: new URL(serverInfo.issuer).host,
        });
      return fail(
        "tool_source_unreachable",
        "The sign-in server didn't accept the request",
      );
    }
    if (result !== "REDIRECT" || !provider.authorizationUrl)
      return fail("internal", "The sign-in couldn't start");

    const url = checkAuthorizationUrl(provider.authorizationUrl.href, {
      issuer: serverInfo.issuer,
      authorizationEndpoint: serverInfo.authorizationEndpoint,
      redirectUri: redirect,
      allowLoopbackHttp: loopbackToolSourcesAllowed(outbound.env),
    });
    if (url.searchParams.get("state") !== provider.stateValue)
      return fail("internal", "The sign-in couldn't start");

    if (!client) {
      const registered = provider.savedClient;
      if (!registered?.client_id)
        return fail("internal", "The sign-in couldn't start");
      const expires = (registered as { client_secret_expires_at?: number })
        .client_secret_expires_at;
      client = await saveClient(db, ownerId, {
        issuer: serverInfo.issuer,
        redirectUri: redirect,
        clientId: registered.client_id,
        clientSecretCiphertext: registered.client_secret
          ? encryptSecret(registered.client_secret)
          : null,
        clientSecretExpiresAt: expires ? new Date(expires * 1000) : null,
        registration: "dynamic",
        serverInfo,
      });
    }

    await clearPending(db, ownerId, resourceUrl);
    await insertPending(db, ownerId, {
      stateHash: sha256(provider.stateValue),
      sessionHash: sha256(sessionId),
      resourceUrl,
      toolSourceId: source.id,
      oauthClientId: client.id,
      codeVerifierCiphertext: encryptSecret(provider.codeVerifier()),
      issuer: serverInfo.issuer,
      now: new Date(),
      ttlMs: PENDING_TTL_MS,
    });
    if (source.authMethod === "none")
      await updateToolSourceRow(db, ownerId, source.id, {
        authMethod: "oauth",
        status: "needs_sign_in",
        lastError: null,
      });
    return ok({ kind: "redirect", url: url.href });
  } catch (e) {
    const r = refused(e);
    if (r) return r;
    if (e instanceof DiscoveryError)
      return fail("tool_source_unreachable", e.message);
    throw e;
  }
}

/**
 * 010 US4, FR-003: stores a client the owner registered with the provider themselves
 * (client ID and optional secret, encrypted), for this deployment's callback address,
 * then starts the sign-in with it. The sign-in server is discovered again from the
 * MCP server's own metadata, so the client is pinned to a listed issuer only.
 */
export async function saveManualClient(
  db: Db,
  ownerId: string,
  sessionId: string,
  input: {
    toolSourceId: string;
    clientId: string;
    clientSecret?: string;
    scopes?: readonly string[];
  },
  outbound: OAuthOutboundOptions = {},
): Promise<ActionResult<StartResult>> {
  const source = await getToolSource(db, ownerId, input.toolSourceId);
  if (!source) return fail("not_found", "Tool source not found");
  if (source.authMethod === "header")
    return fail(
      "invalid_input",
      "This source uses a header token. Switch it to OAuth sign-in first.",
    );
  try {
    const resource = await discoverResource(source.url, outbound);
    if (!resource?.authorization_servers?.length)
      return fail(
        "tool_source_unreachable",
        "This server doesn't offer an OAuth sign-in",
      );
    const issuer = resource.authorization_servers[0];
    assertIssuerListed(issuer, resource);
    await validateAuthorizationServer(issuer, outbound).catch((e) => {
      throw new OAuthRefusedError(
        e instanceof Error ? e.message : "That sign-in server is not allowed",
      );
    });
    const serverInfo = await discoverServer(issuer, outbound);
    await saveClient(db, ownerId, {
      issuer: serverInfo.issuer,
      redirectUri: redirectUri(),
      clientId: input.clientId,
      clientSecretCiphertext: input.clientSecret
        ? encryptSecret(input.clientSecret)
        : null,
      clientSecretExpiresAt: null,
      registration: "manual",
      serverInfo,
    });
  } catch (e) {
    const r = refused(e);
    if (r) return r;
    if (e instanceof DiscoveryError)
      return fail("tool_source_unreachable", e.message);
    throw e;
  }
  return startSignIn(db, ownerId, sessionId, source.id, outbound, input.scopes);
}

export type CallbackOutcome =
  "connected" | "denied" | "stale" | "refused" | "failed";

export type CallbackResult = {
  outcome: CallbackOutcome;
  personaId?: string;
  sourceId?: string;
};

export async function completeSignIn(
  db: Db,
  ownerId: string,
  sessionId: string,
  query: {
    code?: string | null;
    state?: string | null;
    iss?: string | null;
    error?: string | null;
  },
  outbound: OAuthOutboundOptions = {},
): Promise<CallbackResult> {
  if (!query.state) return { outcome: "stale" };
  const pending = await claimPending(
    db,
    ownerId,
    sha256(query.state),
    sha256(sessionId),
  );
  if (!pending) return { outcome: "stale" };
  const source = await getToolSource(db, ownerId, pending.toolSourceId);
  if (!source) return { outcome: "failed" };
  const where = { personaId: source.personaId, sourceId: source.id };
  if (query.iss && query.iss !== pending.issuer)
    return { outcome: "refused", ...where };
  if (query.error)
    return {
      outcome: query.error === "access_denied" ? "denied" : "failed",
      ...where,
    };
  if (!query.code) return { outcome: "failed", ...where };
  const client = await getClient(db, ownerId, pending.oauthClientId);
  if (!client) return { outcome: "failed", ...where };
  // RFC 9207 (owner review of #41, T3): a server that says it sends `iss` must send it,
  // so a response without one can't come from a different server (mix-up).
  if (client.serverInfo.issParameterSupported && !query.iss)
    return { outcome: "refused", ...where };

  const { fetchFn, validateAuthorizationServerURL } =
    oauthFetchOptions(outbound);
  const provider = new PersonaOAuthProvider({
    redirectUri: redirectUri(),
    client: storedClient(client),
    verifier: decryptSecret(Buffer.from(pending.codeVerifierCiphertext)),
    state: query.state,
    hooks: { validateAuthorizationServerURL },
  });
  try {
    await auth(provider, {
      serverUrl: source.url,
      authorizationCode: query.code,
      callbackState: query.state,
      ...(query.iss ? { callbackIssuer: query.iss } : {}),
      fetchFn,
    });
  } catch (e) {
    logError("oauth", e, { step: "callback" });
    return { outcome: "failed", ...where };
  }
  const tokens = provider.savedTokens;
  if (!tokens?.access_token) return { outcome: "failed", ...where };
  const connection = await saveConnectedTokens(db, ownerId, {
    resourceUrl: pending.resourceUrl,
    issuer: client.issuer,
    oauthClientId: client.id,
    providerName: new URL(client.issuer).host,
    ...tokenColumns(tokens),
  });
  await attachSource(db, ownerId, source.id, connection.id);
  return { outcome: "connected", ...where };
}

function tokenColumns(tokens: OAuthTokens, previousRefresh?: Buffer | null) {
  const t = tokens as OAuthTokens & { scope?: string; expires_in?: number };
  return {
    scopes: (t.scope ?? "").slice(0, 2000),
    accessTokenCiphertext: encryptSecret(t.access_token),
    refreshTokenCiphertext: t.refresh_token
      ? encryptSecret(t.refresh_token)
      : (previousRefresh ?? null),
    tokenType: t.token_type ?? null,
    expiresAt: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
  };
}

/**
 * The provider for using a connected sign-in. New tokens from the library (a refresh
 * after a 401) are stored encrypted; invalid credentials, or a need to send the owner
 * to the provider, move the sign-in to "reconnect needed" and delete its tokens
 * (FR-010). US2 adds proactive renewal under a lease (research R9).
 */
export async function providerForConnection(
  db: Db,
  ownerId: string,
  connection: OAuthConnectionRow,
  outbound: OAuthOutboundOptions = {},
): Promise<PersonaOAuthProvider> {
  if (connection.status !== "connected" || !connection.accessTokenCiphertext)
    throw new SignInNeededError(connection.status === "reconnect_needed");
  const client = connection.oauthClientId
    ? await getClient(db, ownerId, connection.oauthClientId)
    : null;
  if (!client) throw new SignInNeededError(true);
  const { validateAuthorizationServerURL } = oauthFetchOptions(outbound);
  const reconnect = async () => {
    await disconnect(
      db,
      ownerId,
      connection.id,
      "reconnect_needed",
      "Sign in again to use this source",
      connection.version,
    );
  };
  return new PersonaOAuthProvider({
    redirectUri: redirectUri(),
    client: storedClient(client),
    tokens: {
      accessToken: decryptSecret(Buffer.from(connection.accessTokenCiphertext)),
      ...(connection.refreshTokenCiphertext
        ? {
            refreshToken: decryptSecret(
              Buffer.from(connection.refreshTokenCiphertext),
            ),
          }
        : {}),
      tokenType: connection.tokenType ?? undefined,
      expiresAt: connection.expiresAt ?? undefined,
      scope: connection.scopes || undefined,
    },
    hooks: {
      validateAuthorizationServerURL,
      onTokens: async (tokens) => {
        // A refresh after a 401 (the library's fallback): stored only if no other
        // renewal won meanwhile (compare-and-set on the version, research R9).
        await db
          .update(oauthConnections)
          .set({
            ...tokenColumns(tokens, connection.refreshTokenCiphertext),
            status: "connected",
            version: connection.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(oauthConnections.ownerId, ownerId),
              eq(oauthConnections.id, connection.id),
              eq(oauthConnections.status, "connected"),
              eq(oauthConnections.version, connection.version),
            ),
          );
      },
      onInvalidate: async (scope) => {
        if (scope === "tokens" || scope === "all") await reconnect();
      },
      onRedirect: reconnect,
    },
  });
}

/**
 * Opens an MCP client for any source: header-token sources as before; OAuth sources
 * with their sign-in's provider, or `SignInNeededError` when there is no usable sign-in.
 */
export async function openSourceClient(
  db: Db,
  ownerId: string,
  source: ToolSourceRow,
  opts: Parameters<typeof openMcpClient>[1] &
    OAuthOutboundOptions & {
      renewWaitMs?: number;
      pollMs?: number;
      refreshTimeoutMs?: number;
    } = {},
): Promise<MCPClient> {
  if (source.authMethod !== "oauth")
    return openMcpClient(source as ToolSourceConnection, opts);
  if (!source.oauthConnectionId) throw new SignInNeededError(false);
  const stored = await getConnection(db, ownerId, source.oauthConnectionId);
  if (!stored) throw new SignInNeededError(false);
  const connection = await ensureFresh(db, ownerId, stored, source.url, opts);
  const authProvider = await providerForConnection(
    db,
    ownerId,
    connection,
    opts,
  );
  return openMcpClient(source as ToolSourceConnection, {
    ...opts,
    authProvider,
  });
}

/**
 * Deletes a sign-in once no tool source uses it (010 research R8), then asks the
 * provider to revoke its tokens (FR-012, T036–T037). The delete and the reference check
 * are one statement; the tokens are gone locally whatever revocation returns.
 * Returns null when another source still uses the sign-in.
 */
export async function releaseConnection(
  db: Db,
  ownerId: string,
  connectionId: string,
): Promise<RevokeOutcome | null> {
  const row = await deleteConnectionIfUnreferenced(db, ownerId, connectionId);
  if (!row) return null;
  const client = row.oauthClientId
    ? await getClient(db, ownerId, row.oauthClientId)
    : null;
  return revokeTokens(row, client);
}

/**
 * Signs out of a sign-in (010 US3, FR-012, threat-model T7): every source that shares it
 * becomes "not connected". The tokens are deleted first (so they're gone locally even if
 * the provider never answers), then the provider is asked to revoke the old values.
 * Returns null when the sign-in doesn't belong to this owner.
 */
export async function signOutConnection(
  db: Db,
  ownerId: string,
  connectionId: string,
): Promise<RevokeOutcome | null> {
  const row = await getConnection(db, ownerId, connectionId);
  if (!row) return null;
  await disconnect(db, ownerId, row.id, "not_connected");
  const client = row.oauthClientId
    ? await getClient(db, ownerId, row.oauthClientId)
    : null;
  return revokeTokens(row, client);
}

/** Renew when the access token expires within this window (FR-009). */
export const RENEW_BEFORE_MS = 60_000;
const LEASE_MS = 30_000;

/**
 * Whole-renewal time limit, below the lease (owner review of #41, T6): a slow sign-in
 * server can't hold the lease past its expiry and let a second refresh start.
 */
export const REFRESH_TIMEOUT_MS = 20_000;

export class RenewalTimeoutError extends Error {
  constructor(
    message = "The sign-in is being renewed. Try again in a moment.",
  ) {
    super(message);
  }
}

/**
 * Renews an expiring access token on use, under the lease (010 FR-009, FR-011,
 * research R9, threat-model T6). The winner refreshes and stores the new pair; everyone
 * else waits for the version to change and then uses the stored pair. A failed renewal
 * (refresh token revoked or rejected) moves the sign-in to "reconnect needed".
 */
export async function ensureFresh(
  db: Db,
  ownerId: string,
  connection: OAuthConnectionRow,
  serverUrl: string,
  opts: OAuthOutboundOptions & {
    renewWaitMs?: number;
    pollMs?: number;
    refreshTimeoutMs?: number;
  } = {},
): Promise<OAuthConnectionRow> {
  if (connection.status !== "connected")
    throw new SignInNeededError(connection.status === "reconnect_needed");
  const expiresAt = connection.expiresAt?.getTime();
  if (expiresAt === undefined || expiresAt - Date.now() > RENEW_BEFORE_MS)
    return connection;
  if (!connection.refreshTokenCiphertext) {
    if (expiresAt > Date.now()) return connection;
    await disconnect(
      db,
      ownerId,
      connection.id,
      "reconnect_needed",
      "Sign in again to use this source",
    );
    throw new SignInNeededError(true);
  }

  const leased = await takeRenewalLease(db, ownerId, connection.id, LEASE_MS);
  if (!leased) return waitForRenewal(db, ownerId, connection, opts);
  const version = leased.version;

  const client = leased.oauthClientId
    ? await getClient(db, ownerId, leased.oauthClientId)
    : null;
  if (!client || !leased.accessTokenCiphertext) {
    await disconnect(
      db,
      ownerId,
      leased.id,
      "reconnect_needed",
      "Sign in again to use this source",
      version,
    );
    throw new SignInNeededError(true);
  }
  const { fetchFn: guarded, validateAuthorizationServerURL } =
    oauthFetchOptions(opts);
  // One deadline for the whole renewal (discovery + token request), below LEASE_MS.
  // A timeout, a network failure or a 5xx is transient: the tokens are kept.
  const deadline = AbortSignal.timeout(
    opts.refreshTimeoutMs ?? REFRESH_TIMEOUT_MS,
  );
  let transient = false;
  const fetchFn: typeof fetch = async (input, init) => {
    const signal = init?.signal
      ? AbortSignal.any([init.signal, deadline])
      : deadline;
    try {
      const res = await guarded(input, { ...init, signal });
      if (res.status >= 500) transient = true;
      return res;
    } catch (e) {
      transient = true;
      throw e;
    }
  };
  let renewed: OAuthTokens | undefined;
  let lost = false;
  const provider = new PersonaOAuthProvider({
    redirectUri: redirectUri(),
    client: storedClient(client),
    tokens: {
      accessToken: decryptSecret(Buffer.from(leased.accessTokenCiphertext)),
      refreshToken: decryptSecret(Buffer.from(leased.refreshTokenCiphertext!)),
      tokenType: leased.tokenType ?? undefined,
      expiresAt: leased.expiresAt ?? undefined,
      scope: leased.scopes || undefined,
    },
    hooks: {
      validateAuthorizationServerURL,
      onTokens: async (t) => {
        renewed = t;
      },
      onInvalidate: async (scope) => {
        if (scope === "tokens" || scope === "all") lost = true;
      },
      onRedirect: async () => {
        // The library fell back to a new sign-in: the refresh token is no good.
        lost = true;
      },
    },
  });
  try {
    await auth(provider, { serverUrl, fetchFn });
  } catch (e) {
    logError("oauth", e, { step: "renew" });
    lost = true;
  }
  if (!renewed?.access_token && transient) {
    await releaseRenewalLease(db, ownerId, leased.id, version);
    throw new RenewalTimeoutError(
      "Couldn't reach the sign-in server to renew access. Try again in a moment.",
    );
  }
  if (!renewed?.access_token || lost) {
    // Only if nothing (a sign-out) changed the sign-in during the refresh.
    await disconnect(
      db,
      ownerId,
      leased.id,
      "reconnect_needed",
      "Sign in again to use this source",
      version,
    );
    const now = await getConnection(db, ownerId, leased.id);
    throw new SignInNeededError(now?.status !== "not_connected");
  }
  const columns = tokenColumns(renewed, leased.refreshTokenCiphertext);
  const row = await saveRenewedTokens(db, ownerId, leased.id, version, columns);
  if (!row) {
    // Signed out (or changed) during the refresh: the new tokens must not live on.
    // Revoke them at the provider; nothing was stored.
    await revokeTokens(
      {
        accessTokenCiphertext: columns.accessTokenCiphertext,
        refreshTokenCiphertext: renewed.refresh_token
          ? columns.refreshTokenCiphertext
          : null,
      },
      client,
      opts,
    );
    const now = await getConnection(db, ownerId, leased.id);
    throw new SignInNeededError(now?.status === "reconnect_needed");
  }
  return row;
}

async function waitForRenewal(
  db: Db,
  ownerId: string,
  before: OAuthConnectionRow,
  opts: { renewWaitMs?: number; pollMs?: number },
): Promise<OAuthConnectionRow> {
  const deadline = Date.now() + (opts.renewWaitMs ?? 5_000);
  const poll = opts.pollMs ?? 250;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, poll));
    const row = await getConnection(db, ownerId, before.id);
    if (!row) throw new SignInNeededError(false);
    if (row.version !== before.version) {
      if (row.status !== "connected")
        throw new SignInNeededError(row.status === "reconnect_needed");
      return row;
    }
  }
  throw new RenewalTimeoutError();
}

/**
 * The banner reason for a source that failed in a reply (FR-010): a sign-in that needs
 * the owner again is reported as such, whatever error the transport raised.
 */
export async function sourceSignInError(
  db: Db,
  ownerId: string,
  source: ToolSourceRow,
  e: unknown,
): Promise<SignInNeededError | null> {
  if (e instanceof SignInNeededError) return e;
  if (source.authMethod !== "oauth") return null;
  if (!source.oauthConnectionId) return new SignInNeededError(false);
  const row = await getConnection(db, ownerId, source.oauthConnectionId);
  if (!row || row.status === "not_connected")
    return new SignInNeededError(false);
  if (row.status === "reconnect_needed") return new SignInNeededError(true);
  return null;
}

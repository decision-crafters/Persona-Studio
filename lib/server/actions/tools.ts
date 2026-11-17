"use server";
import { getDb } from "../db/client";
import { getOwnerSession, withOwner } from "../require-owner";
import * as core from "../tool-service";
import { loopbackOptInActive } from "../mcp/client";
import { fail, ok } from "./result";

/**
 * Tool source Server Actions (T081). Each one re-checks the owner (FR-029). Inputs
 * are validated in `tool-service.ts`; auth header values go in and never come back out.
 */
export async function addToolSource(input: {
  personaId: string;
  name: string;
  url: string;
  transport: "http" | "sse";
  authHeaderName?: string;
  authHeaderValue?: string;
}) {
  return withOwner(async (o) =>
    core.addToolSource(await getDb(), o.ownerId, input),
  );
}
export async function updateToolSource(input: {
  id: string;
  patch: {
    name?: string;
    url?: string;
    transport?: "http" | "sse";
    enabled?: boolean;
    authHeaderName?: string;
    authHeaderValue?: string | null;
  };
}) {
  return withOwner(async (o) =>
    core.updateToolSource(await getDb(), o.ownerId, input),
  );
}
export async function testToolSource(input: { id: string }) {
  return withOwner(async (o) =>
    core.testToolSource(await getDb(), o.ownerId, input),
  );
}
export async function setToolPermission(input: {
  toolId: string;
  permission: "auto" | "approval" | "off";
}) {
  return withOwner(async (o) =>
    core.setToolPermission(await getDb(), o.ownerId, input),
  );
}
export async function acceptToolDrift(input: { toolId: string }) {
  return withOwner(async (o) =>
    core.acceptToolDrift(await getDb(), o.ownerId, input),
  );
}
/** 010 FR-001a: header token, OAuth sign-in or none; the old credential is deleted. */
export async function setToolSourceAuthMethod(
  input:
    | {
        toolSourceId: string;
        method: "header";
        header: { name: string; value: string };
      }
    | { toolSourceId: string; method: "oauth" | "none" },
) {
  return withOwner(async (o) =>
    core.setToolSourceAuthMethod(await getDb(), o.ownerId, input),
  );
}
/**
 * 010 US1: starts an OAuth sign-in. Returns the provider's sign-in address (checked
 * server-side) for a top-level navigation, or "connected" when a sign-in for the same
 * server already exists, "needs_client" when the owner must enter a client (US4), or
 * "choose_scopes" when the server offers more than one scope and none were chosen.
 */
export async function startOAuthSignIn(input: {
  toolSourceId: string;
  scopes?: string[];
}) {
  const s = await getOwnerSession();
  if (!s) return fail("unauthorized", "Sign in as the owner to continue");
  return core.startOAuthSignIn(
    await getDb(),
    s.owner.ownerId,
    s.sessionId,
    input,
  );
}
/**
 * 010 US4: saves a client the owner registered with the provider (secret encrypted,
 * never returned), then starts the sign-in with it.
 */
export async function saveOAuthClient(input: {
  toolSourceId: string;
  clientId: string;
  clientSecret?: string;
  scopes?: string[];
}) {
  const s = await getOwnerSession();
  if (!s) return fail("unauthorized", "Sign in as the owner to continue");
  return core.saveOAuthClient(
    await getDb(),
    s.owner.ownerId,
    s.sessionId,
    input,
  );
}
/** 010 US3: who shares a sign-in, shown before signing out. */
export async function oauthSignOutImpact(input: { connectionId: string }) {
  return withOwner(async (o) =>
    core.oauthSignOutImpact(await getDb(), o.ownerId, input),
  );
}
/** 010 US3: signs out (revoke when offered; tokens deleted either way). */
export async function signOutOAuth(input: { connectionId: string }) {
  return withOwner(async (o) =>
    core.signOutOAuth(await getDb(), o.ownerId, input),
  );
}
export async function removeToolSource(input: { id: string }) {
  return withOwner(async (o) =>
    core.removeToolSource(await getDb(), o.ownerId, input),
  );
}
export async function listToolSources(input: { personaId: string }) {
  return withOwner(async (o) =>
    ok(
      await core.listToolSourcesWithTools(
        await getDb(),
        o.ownerId,
        input.personaId,
      ),
    ),
  );
}

/** Deployment notices for the Tools tab (009 O6): the test-only loopback opt-in. */
export async function toolSourceNotices() {
  return withOwner(async () => ok({ loopbackOptIn: loopbackOptInActive() }));
}

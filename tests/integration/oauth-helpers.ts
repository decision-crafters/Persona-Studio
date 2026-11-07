import { expect } from "vitest";
import type { Db } from "@/lib/server/db/client";
import {
  addToolSource,
  completeOAuthSignIn,
  startOAuthSignIn,
  testToolSource,
} from "@/lib/server/tool-service";
import { completeConsent } from "./helpers";

/**
 * 010 test helpers: add a source pointing at the fake OAuth MCP server and run the real
 * sign-in (start → fake consent → callback), as the owner's session `sessionId`.
 */
export async function addOAuthSource(
  db: Db,
  ownerId: string,
  personaId: string,
  url: string,
  transport: "http" | "sse" = "http",
) {
  const r = await addToolSource(db, ownerId, {
    personaId,
    name: "Fake notes",
    url,
    transport,
  });
  if (!r.ok) throw new Error(r.error.message);
  return r.data.id;
}

export async function startSignIn(
  db: Db,
  ownerId: string,
  sourceId: string,
  sessionId = "session-1",
) {
  const r = await startOAuthSignIn(db, ownerId, sessionId, {
    toolSourceId: sourceId,
  });
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.data;
}

/** Start, consent and callback. Returns the callback result and the consent query. */
export async function signIn(
  db: Db,
  ownerId: string,
  sourceId: string,
  sessionId = "session-1",
) {
  const start = await startSignIn(db, ownerId, sourceId, sessionId);
  expect(start.kind).toBe("redirect");
  if (start.kind !== "redirect") throw new Error("no redirect");
  const back = await completeConsent(start.url);
  const result = await completeOAuthSignIn(db, ownerId, sessionId, {
    code: back.code,
    state: back.state,
    iss: back.iss,
    error: back.error,
  });
  return { result, back, start };
}

/** A source that is connected through a fresh sign-in. */
export async function connectedSource(
  db: Db,
  ownerId: string,
  personaId: string,
  url: string,
) {
  const id = await addOAuthSource(db, ownerId, personaId, url);
  const tested = await testToolSource(db, ownerId, { id });
  expect(tested.ok && tested.data.status).toBe("needs_sign_in");
  const { result } = await signIn(db, ownerId, id);
  expect(result.outcome).toBe("connected");
  return id;
}

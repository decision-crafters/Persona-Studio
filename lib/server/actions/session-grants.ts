"use server";
import { getDb } from "../db/client";
import * as grants from "../grants/service";
import { withOwner } from "../require-owner";

/**
 * 027 T039 (FR-015, FR-016): "Allowed in this session", Stop allowing and End session. Thin
 * and owner-only; the service validates, checks the gate and scopes every read to the owner.
 */
export async function listSessionGrants(
  input: { conversationId: string } | { roomId: string },
) {
  return withOwner(async (o) =>
    grants.listSessionGrants(await getDb(), o.ownerId, input),
  );
}

export async function stopSessionGrant(input: { grantId: string }) {
  return withOwner(async (o) =>
    grants.stopSessionGrant(await getDb(), o.ownerId, input),
  );
}

export async function endGrantSession(
  input: { conversationId: string } | { roomId: string },
) {
  return withOwner(async (o) =>
    grants.endGrantSession(await getDb(), o.ownerId, input),
  );
}

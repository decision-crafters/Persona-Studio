"use server";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import { ok } from "./result";
import { getApprovalSummary as summary } from "../approvals/service";

/** Settings → Tool approvals: the owner's approval counts. Read-only and owner-only. */
export async function getApprovalSummary() {
  return withOwner(async (o) => ok(await summary(await getDb(), o.ownerId)));
}

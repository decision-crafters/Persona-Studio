import "server-only";
import type { Db } from "../db/client";
import { listApprovalRows } from "../repos/tool-calls";
import { summarizeApprovals, type ApprovalSummaryCounts } from "./summary";

/** Settings → Tool approvals counts conversations active in the last this many days. */
export const APPROVAL_SUMMARY_DAYS = 30;

export type ApprovalSummary = ApprovalSummaryCounts & { days: number };

/** The owner's approval counts (read-only; see `summary.ts`). */
export async function getApprovalSummary(
  db: Db,
  ownerId: string,
  now: Date = new Date(),
): Promise<ApprovalSummary> {
  const since = new Date(now.getTime() - APPROVAL_SUMMARY_DAYS * 86_400_000);
  const rows = await listApprovalRows(db, ownerId, since);
  return { ...summarizeApprovals(rows), days: APPROVAL_SUMMARY_DAYS };
}

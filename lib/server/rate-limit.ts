import { and, eq, lt, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { rateLimitCounters } from "./db/schema";

/**
 * Per-owner limits on costly actions (009 FR-021, threat-model U4).
 *
 * Fixed windows in Postgres, so the count is shared by every server instance. One
 * conditional upsert both checks and counts, so concurrent requests can't overshoot:
 * the update only applies while the count is below the limit.
 */
export type RateAction =
  | "chat_reply"
  | "tool_execution"
  | "source_ingest"
  | "oauth_sign_in"
  | "scheduled_run"
  | "schedule_proposal"
  | "webhook_test"
  | "drive_check"
  | "research_run"
  | "artifact_upload"
  | "benchmark_run";

const CONFIG: Record<
  RateAction,
  { env: string; limit: number; windowMs: number; label: string }
> = {
  chat_reply: {
    env: "RATE_LIMIT_CHAT_PER_10_MIN",
    limit: 60,
    windowMs: 10 * 60_000,
    label: "replies",
  },
  tool_execution: {
    env: "RATE_LIMIT_TOOL_EXECUTIONS_PER_HOUR",
    limit: 120,
    windowMs: 60 * 60_000,
    label: "tool calls",
  },
  source_ingest: {
    env: "RATE_LIMIT_INGEST_PER_HOUR",
    limit: 50,
    windowMs: 60 * 60_000,
    label: "adding knowledge",
  },
  // 010 threat-model T11: sign-in starts, so a provider can't be spammed from here.
  oauth_sign_in: {
    env: "RATE_LIMIT_OAUTH_SIGN_IN_PER_HOUR",
    limit: 10,
    windowMs: 60 * 60_000,
    label: "sign-ins",
  },
  // 012 FR-017, threat-model SR4: scheduled runs have their own allowance, so they never
  // use up the owner's interactive chat replies.
  scheduled_run: {
    env: "RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR",
    limit: 30,
    windowMs: 60 * 60_000,
    label: "scheduled runs",
  },
  // 012 FR-040, SR13: a per-owner backstop on schedule proposals across all personas (on a
  // single-owner deployment that is also the whole deployment). The per-persona limit of 5
  // a day is counted from the proposals themselves.
  schedule_proposal: {
    env: "RATE_LIMIT_SCHEDULE_PROPOSALS_PER_DAY",
    limit: 20,
    windowMs: 24 * 60 * 60_000,
    label: "schedule proposals",
  },
  // 012 SR11: "Test" on a schedule's webhook sends a real request; keep it a check, not a
  // way to send a stream of requests to some address.
  webhook_test: {
    env: "RATE_LIMIT_WEBHOOK_TESTS_PER_HOUR",
    limit: 10,
    windowMs: 60 * 60_000,
    label: "webhook tests",
  },
  // 006 FR-007: "Check now" on a persona's Drive sources. Each check also charges its
  // Drive calls to tool_execution; this keeps the button from being hammered.
  drive_check: {
    env: "RATE_LIMIT_DRIVE_CHECKS_PER_HOUR",
    limit: 12,
    windowMs: 60 * 60_000,
    label: "Drive checks",
  },
  // 007 T035: starting research runs (each also spends its own search and page budget).
  research_run: {
    env: "RATE_LIMIT_RESEARCH_RUNS_PER_HOUR",
    limit: 10,
    windowMs: 60 * 60_000,
    label: "research runs",
  },
  // 011 FR-016: uploading a file or saving a new text version of an artifact.
  artifact_upload: {
    env: "RATE_LIMIT_ARTIFACT_UPLOADS_PER_HOUR",
    limit: 50,
    windowMs: 60 * 60_000,
    label: "artifact uploads",
  },
  // 017 FR-007: model benchmark runs (about 10 model calls each), not the chat limit.
  benchmark_run: {
    env: "RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR",
    limit: 3,
    windowMs: 60 * 60_000,
    label: "model benchmarks",
  },
};

export function rateLimitFor(
  action: RateAction,
  env: Record<string, string | undefined> = process.env,
): { limit: number; windowMs: number } {
  const c = CONFIG[action];
  const raw = env[c.env];
  const n = raw === undefined || raw === "" ? NaN : Number(raw);
  return {
    limit: Number.isInteger(n) && n >= 0 ? n : c.limit,
    windowMs: c.windowMs,
  };
}

export type RateResult =
  { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * The fixed window `now` falls in, and the seconds until it ends. Shared by the owner
 * limits here and the demo sandbox's limits (016 R7), so both count windows the same way.
 * Day windows start at 00:00 UTC.
 */
export function fixedWindow(
  now: Date,
  windowMs: number,
): { start: Date; retryAfterSeconds: number } {
  const start = Math.floor(now.getTime() / windowMs) * windowMs;
  return {
    start: new Date(start),
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((start + windowMs - now.getTime()) / 1000),
    ),
  };
}

export async function consumeRateLimit(
  db: Db,
  ownerId: string,
  action: RateAction,
  opts: { limit?: number; windowMs?: number; now?: Date } = {},
): Promise<RateResult> {
  const conf = rateLimitFor(action);
  const limit = opts.limit ?? conf.limit;
  const windowMs = opts.windowMs ?? conf.windowMs;
  const now = opts.now ?? new Date();
  const window = fixedWindow(now, windowMs);
  const start = window.start.getTime();
  const { retryAfterSeconds } = window;
  if (limit <= 0) return { ok: false, retryAfterSeconds };

  const rows = await db
    .insert(rateLimitCounters)
    .values({ ownerId, action, windowStart: new Date(start), count: 1 })
    .onConflictDoUpdate({
      target: [
        rateLimitCounters.ownerId,
        rateLimitCounters.action,
        rateLimitCounters.windowStart,
      ],
      set: { count: sql`${rateLimitCounters.count} + 1` },
      setWhere: sql`${rateLimitCounters.count} < ${limit}`,
    })
    .returning({ count: rateLimitCounters.count });

  // Opportunistic cleanup of this owner's old windows for the action.
  await db
    .delete(rateLimitCounters)
    .where(
      and(
        eq(rateLimitCounters.ownerId, ownerId),
        eq(rateLimitCounters.action, action),
        lt(rateLimitCounters.windowStart, new Date(start - 2 * windowMs)),
      ),
    );

  return rows.length ? { ok: true } : { ok: false, retryAfterSeconds };
}

/** "You've hit the limit for {action}. Try again in {minutes} min." (contract). */
export function rateLimitMessage(
  action: RateAction,
  retryAfterSeconds: number,
): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `You've hit the limit for ${CONFIG[action].label}. Try again in ${minutes} min.`;
}

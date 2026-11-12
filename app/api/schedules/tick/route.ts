import { createHash, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/server/db/client";
import { runTick } from "@/lib/server/schedules/tick";

/**
 * The scheduler's tick (012 contracts/tick.md; FR-028, FR-029; threat-model SR1).
 *
 * Called every 15 minutes by the static schedule in vercel.json, or by any external
 * scheduler when self-hosting, with `Authorization: Bearer $CRON_SECRET`. It reads no
 * body or query, answers with counts only, and refuses everything while no secret is
 * configured. Started runs execute in this invocation (`after()`), so a run's time limit
 * (4 minutes) fits inside `maxDuration`.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MIN_SECRET_LENGTH = 16;
const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(header: string | null, secret: string): boolean {
  const expected = `Bearer ${secret}`;
  // Hashing first gives equal lengths, so the comparison takes the same time either way.
  return timingSafeEqual(digest(header ?? ""), digest(expected));
}

async function tick(request: Request) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (secret.length < MIN_SECRET_LENGTH)
    return Response.json(
      { error: { code: "not_configured" } },
      { status: 503 },
    );
  if (!authorized(request.headers.get("authorization"), secret))
    return Response.json({ error: { code: "unauthorized" } }, { status: 401 });
  const summary = await runTick(await getDb());
  return Response.json(summary, {
    headers: { "cache-control": "no-store" },
  });
}

export async function POST(request: Request) {
  return tick(request);
}

/**
 * Vercel's legacy `crons` setting calls with GET (the documented fallback, 012 T060). Same
 * bearer check and same effect; it reads no query string either.
 */
export async function GET(request: Request) {
  return tick(request);
}

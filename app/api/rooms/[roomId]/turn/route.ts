import { createUIMessageStreamResponse } from "ai";
import { after } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import { bodyOf } from "@/lib/server/rooms/http";
import { requestSignal } from "@/lib/server/request-signal";
import { logError } from "@/lib/server/log";

export const runtime = "nodejs";
export const maxDuration = 60;
/** A turn stops (and is saved as stopped) this long before `maxDuration` (#15). */
const TURN_LIMIT_MS = (maxDuration - 10) * 1000;

/**
 * POST /api/rooms/{roomId}/turn: one speaker's turn, or its resume after approvals. The
 * response is one assistant message's UI stream, as for /api/chat (002 http-routes.md).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const crossSite = crossSiteRefusal(request);
  if (crossSite) return crossSite;
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  const { roomId } = await params;
  const body = await bodyOf(request);
  const r = await runRoomTurn(
    { db: await getDb(), ownerId: owner.ownerId },
    { ...(body && typeof body === "object" ? body : {}), roomId },
    { signal: requestSignal(request, { timeoutMs: TURN_LIMIT_MS }) },
  );
  if (!r.ok)
    return Response.json(
      { error: { code: r.code, message: r.message } },
      {
        status: r.status,
        ...(r.retryAfterSeconds !== undefined
          ? { headers: { "retry-after": String(r.retryAfterSeconds) } }
          : {}),
      },
    );
  // The reply is saved, and the round completed when this was its last turn, after the
  // response has closed. after() keeps the function alive for that, where a serverless
  // host could otherwise pause it and leave the room locked for minutes (#15).
  after(r.done.catch((e) => logError("rooms.turn.done", e, { roomId })));
  return createUIMessageStreamResponse({ stream: r.stream });
}

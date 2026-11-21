import { createUIMessageStreamResponse } from "ai";
import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import { bodyOf } from "@/lib/server/rooms/http";
import { requestSignal } from "@/lib/server/request-signal";

export const runtime = "nodejs";
export const maxDuration = 60;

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
    { signal: requestSignal(request) },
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
  return createUIMessageStreamResponse({ stream: r.stream });
}

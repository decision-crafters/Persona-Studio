import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { stopRound } from "@/lib/server/rooms/rounds";
import { jsonOf } from "@/lib/server/rooms/http";

export const runtime = "nodejs";

/** POST /api/rooms/{roomId}/rounds/{roundId}/stop (002 contracts/http-routes.md). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string; roundId: string }> },
) {
  const crossSite = crossSiteRefusal(request);
  if (crossSite) return crossSite;
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  const { roomId, roundId } = await params;
  return jsonOf(
    await stopRound(await getDb(), owner.ownerId, { roomId, roundId }),
  );
}

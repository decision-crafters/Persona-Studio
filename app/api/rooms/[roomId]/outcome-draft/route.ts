import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { draftOutcome } from "@/lib/server/rooms/outcomes";
import { bodyOf, jsonOf } from "@/lib/server/rooms/http";

export const runtime = "nodejs";
export const maxDuration = 60;

/** POST /api/rooms/{roomId}/outcome-draft (002 contracts/http-routes.md). */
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
  return jsonOf(
    await draftOutcome(
      { db: await getDb(), ownerId: owner.ownerId },
      { ...(body && typeof body === "object" ? body : {}), roomId },
    ),
  );
}

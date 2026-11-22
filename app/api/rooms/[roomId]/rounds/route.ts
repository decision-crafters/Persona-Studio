import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { startRound } from "@/lib/server/rooms/rounds";
import { addRunInput } from "@/lib/server/rooms/runs/typing";
import { bodyOf, jsonOf } from "@/lib/server/rooms/http";

export const runtime = "nodejs";

/** POST /api/rooms/{roomId}/rounds: start a round (002 contracts/http-routes.md). */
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
  const input = { ...(body && typeof body === "object" ? body : {}), roomId };
  const db = await getDb();
  // 003 US3 (FR-011): during a run, the owner's message joins the room for the members'
  // next turns instead of starting an owner round.
  if ((input as { kind?: unknown }).kind === "message") {
    const stored = await addRunInput(db, owner.ownerId, input);
    if (stored) return jsonOf(stored);
  }
  return jsonOf(await startRound(db, owner.ownerId, input));
}

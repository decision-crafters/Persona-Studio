import { getDb } from "@/lib/server/db/client";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";

export const runtime = "nodejs";
export const maxDuration = 60;

/** POST /api/chat (contracts/chat-stream.md). */
export async function POST(request: Request) {
  const crossSite = crossSiteRefusal(request);
  if (crossSite) return crossSite;
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  return handleChat(request, { db: await getDb(), ownerId: owner.ownerId });
}

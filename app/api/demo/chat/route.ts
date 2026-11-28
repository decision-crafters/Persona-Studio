import { getDb } from "@/lib/server/db/client";
import { handleDemoChat } from "@/lib/server/demo/handle-demo-chat";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * POST /api/demo/chat (016 contracts/demo-chat.md): the public Try it sandbox. No
 * session; refused unless the owner has turned the demo on. All checks are in the handler.
 */
export async function POST(request: Request) {
  return handleDemoChat(request, { db: await getDb() });
}

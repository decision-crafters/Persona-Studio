import { eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { workspaceSettings } from "./db/schema";
import { defaultChatModelId } from "./ai/providers";

/**
 * Which chat model a persona uses (moved from settings-service, 007): kept free of Next.js
 * and queue imports so durable workflow steps can load it.
 */
export async function workspaceRow(db: Db, ownerId: string) {
  const [row] = await db
    .select()
    .from(workspaceSettings)
    .where(eq(workspaceSettings.ownerId, ownerId));
  return row ?? null;
}

/** The model a reply uses: persona → workspace → deployment default. */
export function resolveChatModelId(
  personaModel: string | null | undefined,
  workspaceModel: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): string {
  return personaModel || workspaceModel || defaultChatModelId(env);
}

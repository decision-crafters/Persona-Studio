import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { deployment, workspaceSettings } from "../db/schema";

/**
 * Whether the public demo is on (016 FR-013, research R8, threat row DM8). The only thing
 * the sandbox reads from the owner's side: `workspace_settings.features.demo` for the
 * deployment owner. Off with no owner, and off until the owner turns it on. Read on every
 * request, with no cache, so a change applies on the next request.
 */
export async function isDemoEnabled(db: Db): Promise<boolean> {
  const [row] = await db
    .select({ features: workspaceSettings.features })
    .from(deployment)
    .innerJoin(
      workspaceSettings,
      eq(workspaceSettings.ownerId, deployment.ownerId),
    )
    .limit(1);
  return row?.features.demo === true;
}

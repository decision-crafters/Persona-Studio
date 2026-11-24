import { logError } from "../log";

type Startable = { start?: () => Promise<void> };

/**
 * Starts the durable run engine's World when the server boots (#202). The Local World
 * (development) and the Postgres World (self-hosting) re-enqueue active runs and release
 * steps a killed process left running only in `start()`; without it, a run that was mid-turn
 * at a restart never moves again. Vercel's managed World has no `start`, so this does nothing
 * there. A failure is logged, not thrown: the app still serves pages, and runs recover on the
 * next boot.
 */
export async function startWorkflowWorld(
  runtime: string | undefined,
  getWorld: () => Promise<Startable>,
) {
  if (runtime === "edge") return false;
  try {
    const world = await getWorld();
    if (typeof world.start !== "function") return false;
    await world.start();
    return true;
  } catch (error) {
    logError("workflow-boot", error);
    return false;
  }
}

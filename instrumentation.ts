/**
 * Next.js calls `register()` once when a server instance starts. It starts the durable run
 * engine's World so runs interrupted by a restart resume (#202; lib/server/workflow/boot.ts).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startWorkflowWorld } = await import("./lib/server/workflow/boot");
  await startWorkflowWorld(process.env.NEXT_RUNTIME, async () => {
    const { getWorld } = await import("workflow/runtime");
    return getWorld();
  });
}

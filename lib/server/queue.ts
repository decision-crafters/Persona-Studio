import "server-only";
import { after } from "next/server";
import { getDb } from "./db/client";
import { logError } from "./log";
import { ingestSource, type KnowledgeIngestMessage } from "./ingestion/ingest";

export const INGEST_TOPIC = "knowledge-ingest";

/**
 * Inline unless INGESTION_MODE=queue (research R5). Vercel Queues needs the consumer trigger
 * in vercel.json, so it is opt-in; inline runs the same ingestSource() through after().
 */
export function ingestionMode(env = process.env): "queue" | "inline" {
  return env.INGESTION_MODE === "queue" ? "queue" : "inline";
}

export async function enqueueIngest(
  msg: KnowledgeIngestMessage,
): Promise<void> {
  if (ingestionMode() === "queue") {
    const { send } = await import("@vercel/queue");
    await send(INGEST_TOPIC, msg);
    return;
  }
  const run = async () => {
    try {
      await ingestSource(await getDb(), msg, { inline: true });
    } catch (e) {
      logError("ingest.inline", e, { sourceId: msg.sourceId });
    }
  };
  try {
    after(run);
  } catch {
    // Outside a request scope (scripts, tests): run now.
    await run();
  }
}

/**
 * 012: starts a claimed scheduled run. Inline through `after()` (or now, outside a
 * request); a queue topic arrives with the tick (PR4). Errors are logged, and the run's
 * lease makes sure a crashed run is marked failed later.
 */
export async function enqueueScheduledRun(runId: string): Promise<void> {
  const run = async () => {
    try {
      const { executeScheduledRun } = await import("./schedules/run");
      await executeScheduledRun(await getDb(), runId);
    } catch (e) {
      logError("schedules.inline", e, { runId });
    }
  };
  try {
    after(run);
  } catch {
    await run();
  }
}

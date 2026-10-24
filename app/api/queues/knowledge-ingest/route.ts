import { handleCallback } from "@vercel/queue";
import { getDb } from "@/lib/server/db/client";
import {
  ingestSource,
  type KnowledgeIngestMessage,
} from "@/lib/server/ingestion/ingest";

export const runtime = "nodejs";
export const maxDuration = 800;

const MAX_DELIVERIES = 5;

/**
 * Private Vercel Queues consumer (T048). Only used with INGESTION_MODE=queue and the
 * trigger in vercel.json (see docs/deploy.md). Throwing makes the queue retry.
 */
export const POST = handleCallback<KnowledgeIngestMessage>(
  async (message, metadata) => {
    if (message?.v !== 1) return; // unknown payload: ack and drop
    await ingestSource(await getDb(), message, {
      finalAttempt: metadata.deliveryCount >= MAX_DELIVERIES,
    });
  },
  { visibilityTimeoutSeconds: 600 },
);

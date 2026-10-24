import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { providerStatus } from "@/lib/server/ai/providers";
import { ingestionMode } from "@/lib/server/queue";

export const dynamic = "force-dynamic";

/** Public uptime check (contracts/http-routes.md). No secrets and no counts. */
export async function GET() {
  let db: "ok" | "error" = "ok";
  try {
    await (await getDb()).execute(sql`select 1`);
  } catch {
    db = "error";
  }
  const status = providerStatus();
  return NextResponse.json(
    {
      ok: db === "ok",
      db,
      chatProvider: status.chatProvider,
      embeddings: status.embeddings,
      ingestion: ingestionMode(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

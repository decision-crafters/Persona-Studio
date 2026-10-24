import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { providerStatus } from "@/lib/server/ai/providers";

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
      ingestion:
        process.env.INGESTION_MODE === "inline" || !process.env.VERCEL
          ? "inline"
          : "queue",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

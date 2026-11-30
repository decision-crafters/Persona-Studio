import { handleResetRequest } from "@/lib/server/account/reset";

export const runtime = "nodejs";
export const maxDuration = 30;

/** POST /api/account/reset-request (019). Public; 404 unless email reset is available. */
export async function POST(request: Request) {
  return handleResetRequest(request);
}

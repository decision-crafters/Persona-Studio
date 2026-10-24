import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { getSourceSnapshot } from "@/lib/server/knowledge-service";

export const runtime = "nodejs";

/** "View whole document" (FR-011): the extracted-text snapshot of one source version. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ sourceId: string; version: string }> },
) {
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  const { sourceId, version } = await params;
  const v = Number(version);
  const snap =
    Number.isInteger(v) && v > 0
      ? await getSourceSnapshot(await getDb(), owner.ownerId, sourceId, v)
      : null;
  if (!snap)
    return Response.json({ error: { code: "not_found" } }, { status: 404 });
  return new Response(snap.text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Source-Title": encodeURIComponent(snap.title),
    },
  });
}

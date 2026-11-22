import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { safeName } from "@/lib/server/blob";
import { readArtifactDownload } from "@/lib/server/artifacts/service";

export const runtime = "nodejs";

/** Owner download of one artifact version (011 FR-010). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ artifactId: string; version: string }> },
) {
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  const { artifactId, version } = await params;
  const versionNo = Number(version);
  if (!artifactId || !Number.isInteger(versionNo) || versionNo < 1)
    return Response.json({ error: { code: "not_found" } }, { status: 404 });
  const url = new URL(request.url);
  const includeSources = url.searchParams.get("includeSources") === "1";
  const file = await readArtifactDownload(
    await getDb(),
    owner.ownerId,
    artifactId,
    versionNo,
    includeSources,
  );
  if (!file)
    return Response.json({ error: { code: "not_found" } }, { status: 404 });
  const filename = safeName(file.filename);
  const inline =
    url.searchParams.get("disposition") === "inline" &&
    file.mimeType === "application/pdf";
  return new Response(Buffer.from(file.body), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

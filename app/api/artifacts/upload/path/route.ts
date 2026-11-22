import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { getPersona } from "@/lib/server/repos/personas";
import {
  blobUploadSetupError,
  isAllowedUpload,
  safeName,
} from "@/lib/server/blob";

export const runtime = "nodejs";

/** Mints artifacts/{ownerId}/{personaId}/{uuid}-{safeName} for a presigned upload. */
export async function POST(request: Request) {
  const crossSite = crossSiteRefusal(request);
  if (crossSite) return crossSite;
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  const setup = blobUploadSetupError();
  if (setup)
    return Response.json(
      { error: { code: "storage_not_configured", message: setup } },
      { status: 503 },
    );
  const body = (await request.json().catch(() => ({}))) as {
    personaId?: string;
    name?: string;
  };
  if (!body.personaId || !body.name)
    return Response.json({ error: { code: "invalid_input" } }, { status: 400 });
  if (!isAllowedUpload(body.name, ""))
    return Response.json(
      { error: { code: "unsupported_type" } },
      { status: 415 },
    );
  if (!(await getPersona(await getDb(), owner.ownerId, body.personaId)))
    return Response.json({ error: { code: "not_found" } }, { status: 404 });
  return Response.json({
    pathname: `artifacts/${owner.ownerId}/${body.personaId}/${randomUUID()}-${safeName(body.name)}`,
  });
}

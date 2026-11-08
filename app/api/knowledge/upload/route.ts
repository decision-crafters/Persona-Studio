import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { getPersona } from "@/lib/server/repos/personas";
import {
  ALLOWED_UPLOAD_TYPES,
  blobMode,
  blobUploadSetupError,
  getBlobStore,
  isAllowedUpload,
  maxSourcesPerPersona,
  maxUploadBytes,
  safeName,
  tooLargeMessage,
  tooManySourcesMessage,
  UNSUPPORTED_TYPE_MESSAGE,
  UPLOAD_PATH,
} from "@/lib/server/blob";
import { listSources } from "@/lib/server/repos/knowledge";
import { logError } from "@/lib/server/log";

class SourceLimitError extends Error {}

export const runtime = "nodejs";

/**
 * Knowledge uploads (T049, http-routes.md).
 * - Vercel: presigned client upload (`handleUploadPresigned`), which works with OIDC
 *   (BLOB_STORE_ID) or a read-write token; the browser PUTs straight to Blob.
 * - Local development without Blob: multipart POST stored under .blob-local/.
 * Registration happens afterwards in the `registerUploadedSource` action.
 *
 * 009 (FR-020, threat-model U1–U3, K5): the type rule is `isAllowedUpload`, the size and
 * per-persona source limits are checked before anything is stored, the bytes are checked
 * again in ingestion, and refusals use fixed messages (contracts/security-checks.md).
 */
export async function POST(request: Request) {
  const crossSite = crossSiteRefusal(request);
  if (crossSite) return crossSite;
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  const db = await getDb();
  const checkPath = async (pathname: string, clientPayload: string | null) => {
    const m = UPLOAD_PATH.exec(pathname);
    let personaId: string | undefined;
    try {
      personaId = JSON.parse(clientPayload ?? "{}").personaId;
    } catch {}
    if (!m || m[1] !== owner.ownerId || m[2] !== personaId)
      throw new Error("Invalid upload path");
    if (!(await getPersona(db, owner.ownerId, personaId!)))
      throw new Error("Persona not found");
    if (
      (await listSources(db, owner.ownerId, personaId!)).length >=
      maxSourcesPerPersona()
    )
      throw new SourceLimitError(tooManySourcesMessage());
  };

  if (
    (request.headers.get("content-type") ?? "").startsWith(
      "multipart/form-data",
    )
  ) {
    if (blobMode() !== "local")
      return NextResponse.json(
        { error: { code: "invalid_input", message: "Use the Blob upload" } },
        { status: 400 },
      );
    const form = await request.formData();
    const file = form.get("file");
    const personaId = String(form.get("personaId") ?? "");
    if (!(file instanceof File))
      return NextResponse.json(
        { error: { code: "invalid_input" } },
        { status: 400 },
      );
    if (!isAllowedUpload(file.name, file.type))
      return NextResponse.json(
        {
          error: {
            code: "unsupported_type",
            message: UNSUPPORTED_TYPE_MESSAGE,
          },
        },
        { status: 415 },
      );
    if (file.size > maxUploadBytes())
      return NextResponse.json(
        { error: { code: "limit_exceeded", message: tooLargeMessage() } },
        { status: 413 },
      );
    const pathname = `knowledge/${owner.ownerId}/${personaId}/${randomUUID()}-${safeName(file.name)}`;
    try {
      await checkPath(pathname, JSON.stringify({ personaId }));
    } catch (e) {
      if (e instanceof SourceLimitError)
        return NextResponse.json(
          { error: { code: "limit_exceeded", message: e.message } },
          { status: 409 },
        );
      return NextResponse.json(
        { error: { code: "not_found", message: "Persona not found" } },
        { status: 404 },
      );
    }
    await getBlobStore().put(
      pathname,
      new Uint8Array(await file.arrayBuffer()),
      file.type || "application/octet-stream",
    );
    return NextResponse.json({ pathname });
  }

  const setup = blobUploadSetupError();
  if (setup)
    return NextResponse.json(
      { error: { code: "storage_not_configured", message: setup } },
      { status: 503 },
    );
  const { handleUploadPresigned } = await import("@vercel/blob/client");
  const { issueSignedToken } = await import("@vercel/blob");
  try {
    const body = await request.json();
    const result = await handleUploadPresigned({
      body,
      request,
      getSignedToken: async (pathname, clientPayload) => {
        await checkPath(pathname, clientPayload);
        return {
          token: await issueSignedToken({
            pathname,
            operations: ["put"],
            allowedContentTypes: ALLOWED_UPLOAD_TYPES,
            maximumSizeInBytes: maxUploadBytes(),
          }),
          urlOptions: {
            allowedContentTypes: ALLOWED_UPLOAD_TYPES,
            maximumSizeInBytes: maxUploadBytes(),
            addRandomSuffix: false,
          },
        };
      },
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof SourceLimitError)
      return NextResponse.json(
        { error: { code: "limit_exceeded", message: e.message } },
        { status: 409 },
      );
    logError("upload", e);
    return NextResponse.json(
      {
        error: {
          code: "invalid_input",
          message: "The upload couldn't be started. Try again.",
        },
      },
      { status: 400 },
    );
  }
}

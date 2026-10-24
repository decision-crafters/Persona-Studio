import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { getPersona } from "@/lib/server/repos/personas";
import {
  ALLOWED_UPLOAD_TYPES,
  blobMode,
  getBlobStore,
  maxUploadBytes,
  safeName,
  UPLOAD_PATH,
} from "@/lib/server/blob";

export const runtime = "nodejs";

/**
 * Knowledge uploads (T049, http-routes.md).
 * - Vercel: presigned client upload (`handleUploadPresigned`), which works with OIDC
 *   (BLOB_STORE_ID) or a read-write token; the browser PUTs straight to Blob.
 * - Local development without Blob: multipart POST stored under .blob-local/.
 * Registration happens afterwards in the `registerUploadedSource` action.
 */
export async function POST(request: Request) {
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
    if (
      !ALLOWED_UPLOAD_TYPES.includes(file.type) &&
      !/\.(md|markdown|txt|pdf)$/i.test(file.name)
    )
      return NextResponse.json(
        {
          error: {
            code: "invalid_input",
            message: "Choose a PDF, text or Markdown file",
          },
        },
        { status: 400 },
      );
    if (file.size > maxUploadBytes())
      return NextResponse.json(
        { error: { code: "limit_exceeded", message: "File is too large" } },
        { status: 413 },
      );
    const pathname = `knowledge/${owner.ownerId}/${personaId}/${randomUUID()}-${safeName(file.name)}`;
    try {
      await checkPath(pathname, JSON.stringify({ personaId }));
    } catch (e) {
      return NextResponse.json(
        { error: { code: "not_found", message: (e as Error).message } },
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
    return NextResponse.json(
      { error: { code: "invalid_input", message: (e as Error).message } },
      { status: 400 },
    );
  }
}

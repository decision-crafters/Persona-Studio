import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/server/db/client";
import { ownerOr401 } from "@/lib/server/require-owner";
import { crossSiteRefusal } from "@/lib/server/request-origin";
import { getPersona } from "@/lib/server/repos/personas";
import { checkUploadContent } from "@/lib/server/ingestion/content-check";
import { IngestError } from "@/lib/server/ingestion/types";
import { consumeRateLimit, rateLimitMessage } from "@/lib/server/rate-limit";
import { logError } from "@/lib/server/log";
import {
  ALLOWED_UPLOAD_TYPES,
  ARTIFACT_UPLOAD_PATH,
  blobMode,
  blobUploadSetupError,
  getBlobStore,
  isAllowedUpload,
  maxArtifactsPerPersona,
  maxUploadBytes,
  safeName,
  tooLargeMessage,
  tooManyArtifactsMessage,
  UNSUPPORTED_TYPE_MESSAGE,
} from "@/lib/server/blob";
import { sql, and, eq } from "drizzle-orm";
import { artifacts } from "@/lib/server/db/schema";

export const runtime = "nodejs";

class ArtifactLimitError extends Error {}

/**
 * Artifact uploads (011 http-routes.md). Stores a private file, then
 * `registerUploadedArtifact` / `addArtifactUploadVersion` records the version.
 */
export async function POST(request: Request) {
  const crossSite = crossSiteRefusal(request);
  if (crossSite) return crossSite;
  const owner = await ownerOr401(request);
  if (owner instanceof Response) return owner;
  const db = await getDb();

  const checkPath = async (
    pathname: string,
    personaId: string,
    intent: string,
  ) => {
    const match = ARTIFACT_UPLOAD_PATH.exec(pathname);
    if (!match || match[1] !== owner.ownerId || match[2] !== personaId)
      throw new Error("Invalid upload path");
    if (!(await getPersona(db, owner.ownerId, personaId)))
      throw new Error("Persona not found");
    if (intent === "version") return;
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(artifacts)
      .where(
        and(
          eq(artifacts.ownerId, owner.ownerId),
          eq(artifacts.personaId, personaId),
        ),
      );
    if ((row?.n ?? 0) >= maxArtifactsPerPersona())
      throw new ArtifactLimitError(tooManyArtifactsMessage());
  };

  const charge = async () => {
    const limited = await consumeRateLimit(
      db,
      owner.ownerId,
      "artifact_upload",
    );
    if (!limited.ok)
      return NextResponse.json(
        {
          error: {
            code: "rate_limited",
            message: rateLimitMessage(
              "artifact_upload",
              limited.retryAfterSeconds,
            ),
          },
        },
        { status: 429 },
      );
    return null;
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
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind =
      file.type === "application/pdf" || /\.pdf$/i.test(file.name)
        ? "pdf"
        : file.type === "text/markdown" || /\.(md|markdown)$/i.test(file.name)
          ? "markdown"
          : "text";
    try {
      checkUploadContent(kind, bytes);
    } catch (e) {
      const message =
        e instanceof IngestError ? e.message : "This file can't be added.";
      return NextResponse.json(
        { error: { code: "invalid_input", message } },
        { status: 400 },
      );
    }
    const pathname = `artifacts/${owner.ownerId}/${personaId}/${randomUUID()}-${safeName(file.name)}`;
    const intent = String(form.get("intent") ?? "create");
    try {
      await checkPath(pathname, personaId, intent);
    } catch (e) {
      if (e instanceof ArtifactLimitError)
        return NextResponse.json(
          { error: { code: "limit_exceeded", message: e.message } },
          { status: 429 },
        );
      return NextResponse.json(
        { error: { code: "not_found", message: "Persona not found" } },
        { status: 404 },
      );
    }
    const limited = await charge();
    if (limited) return limited;
    await getBlobStore().put(
      pathname,
      bytes,
      file.type || "application/octet-stream",
    );
    return NextResponse.json({
      pathname,
      contentType: file.type || "application/octet-stream",
      size: bytes.byteLength,
    });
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
        let personaId = "";
        let intent = "create";
        try {
          const payload = JSON.parse(clientPayload ?? "{}") as {
            personaId?: string;
            intent?: string;
          };
          personaId = payload.personaId ?? "";
          intent = payload.intent ?? "create";
        } catch {}
        await checkPath(pathname, personaId, intent);
        const limited = await charge();
        if (limited) throw new ArtifactLimitError("rate");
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
    if (e instanceof ArtifactLimitError && e.message !== "rate")
      return NextResponse.json(
        { error: { code: "limit_exceeded", message: e.message } },
        { status: 429 },
      );
    if (e instanceof ArtifactLimitError)
      return NextResponse.json(
        { error: { code: "rate_limited", message: "Too many uploads." } },
        { status: 429 },
      );
    logError("artifact-upload", e);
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

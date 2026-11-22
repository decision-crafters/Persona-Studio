# Route Handlers: Artifacts (011)

All routes run on the Node.js runtime (`export const runtime = "nodejs"`), enforce `crossSiteRefusal(request)` (where applicable for mutating requests) and `ownerOr401(request)` (covered automatically by `tests/integration/route-sweep.test.ts`).

## `POST /api/artifacts/upload`

Upload a Markdown, plain text, or PDF artifact file directly to private Blob storage before calling `registerUploadedArtifact` or `addArtifactUploadVersion`. Mirrors `app/api/knowledge/upload/route.ts`.

- **Auth & CSRF**: `crossSiteRefusal` + `ownerOr401`.
- **Modes**:
  - **Vercel Blob** (`blobMode() === "vercel"`): presigned client upload (`handleUpload` / `handleUploadPresigned`) verifying pathname `^artifacts\/([^/]+)\/([^/]+)\/[0-9a-f-]{36}-[\w.\-]+$`, `ownerId` + `personaId` ownership, allowed MIME types (`text/markdown`, `text/plain`, `application/pdf`), max size `maxUploadBytes()`, and per-persona artifact cap.
  - **Local dev** (`blobMode() === "local"`): `multipart/form-data` storing into `.blob-local/artifacts/{ownerId}/{personaId}/{uuid}-{safeName}`.
- **Responses**: `200` with upload payload / `{ pathname, contentType, size }`; `400` invalid input; `401` unauthorized; `413` too large; `415` unsupported type; `429` cap exceeded.

## `POST /api/artifacts/upload/path`

Mints a validated Blob pathname `artifacts/{ownerId}/{personaId}/{uuid}-{safeName}` for client-side presigned upload, matching `app/api/knowledge/upload/path/route.ts`.

## `GET /api/artifacts/[artifactId]/versions/[version]/download`

Download (or inline-preview for PDF when `?disposition=inline` and explicitly requested for PDF viewer) a single artifact version.

- **Auth**: `ownerOr401(request)`; returns `404` if `artifactId` or `version` does not exist for `ownerId`.
- **Query params**:
  - `includeSources=1` (optional, for `text/markdown` or `text/plain` versions with citations): appends `buildSourcesSection()` at download time without modifying the immutable stored version.
- **Security headers**:
  - `Content-Disposition: attachment; filename="...safeName..."` (RFC 5987 safe ASCII filename)
  - `Content-Type: <validated mimeType>` (falling back to `application/octet-stream` for untrusted/unknown write-tool files, never `text/html` or `image/svg+xml` inline!)
  - `X-Content-Type-Options: nosniff`
  - `Cache-Control: private, no-store`

# HTTP routes: Skills (013)

All routes are owner-session gated (`ownerOr401`). `tests/integration/route-sweep.test.ts` must discover them.

## `POST /api/skills/upload`

Uploads a skill ZIP to the private Blob store for `prepareSkillInstallFromZip`.

- Auth: `ownerOr401`
- Rate limit: `skill_upload`
- Limits: `maxUploadBytes()`, ZIP content type, path-escape rejection, no symlinks outside the root
- Response: `200 { pathname, contentType, size }` or `400` / `401` / `413` / `415` / `429`

## `GET /api/skills/runs/[skillRunId]/outputs/[outputId]/download`

Downloads one run output as an attachment.

- Auth: `ownerOr401`; 404 if not owned
- Headers: `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`

## `GET /api/skills/runs/[skillRunId]/log`

Downloads the sanitized stdout/stderr snapshot as an attachment (same headers).

# Deploying Persona Studio

## Vercel target

- Team: `decision-crafters-projects`, on the **Pro** plan (Fluid compute, Node.js 24, functions up to **800 s**).
- `app/api/chat/route.ts` keeps `maxDuration = 60` (plan.md constraint). Long work never runs in the chat request.
- `app/api/queues/knowledge-ingest/route.ts` (the private Vercel Queues consumer) may use up to 800 s; it uses `visibilityTimeoutSeconds: 600`, so a message is redelivered only after a consumer has had 10 minutes.
- Integrations: Neon Postgres (Vercel Marketplace) injects `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (or `POSTGRES_URL` and `POSTGRES_URL_NON_POOLING`, which the app accepts as aliases); a **private** Blob store injects `BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY` and authenticates with Vercel OIDC. Uploads use presigned URLs (`handleUploadPresigned` + `uploadPresigned`), so no `BLOB_READ_WRITE_TOKEN` is needed; if one is set, the SDK uses it as a fallback. Connect the store from the project's **Storage** tab: a store made with `vercel blob create-store` may connect only `BLOB_READ_WRITE_TOKEN`, and without `BLOB_WEBHOOK_PUBLIC_KEY` the upload routes answer 503 `storage_not_configured`.
- `vercel.json` sets `"framework": "nextjs"`, so a project created with `vercel project add` or the CLI builds as Next.js (a project left on the "Other" preset serves 404s).
- Secrets to add: `OLLAMA_API_KEY` (or the alias `OLLAMA_CLOUD_API_KEY`), `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY`. On Vercel the AI Gateway (embeddings) authenticates with `VERCEL_OIDC_TOKEN`; elsewhere set `AI_GATEWAY_API_KEY` or `EMBEDDING_MODEL=none`.

## Knowledge ingestion

Ingestion runs **inline** by default: `registerUploadedSource`/`addUrlSource` schedule `ingestSource()` with Next `after()` inside the action's request. Inline mode caps PDFs at `INLINE_MAX_PAGES`.

To move it to Vercel Queues, set `INGESTION_MODE=queue` and add the consumer trigger to `vercel.json`:

```json
{
  "functions": {
    "app/api/queues/knowledge-ingest/route.ts": {
      "maxDuration": 800,
      "experimentalTriggers": [
        {
          "type": "queue/v2beta",
          "topic": "knowledge-ingest",
          "maxDeliveries": 5
        }
      ]
    }
  }
}
```

The consumer (`app/api/queues/knowledge-ingest/route.ts`) is already in the app and is idempotent (stale versions are dropped, chunks are replaced in one transaction).

## Replacing the encryption key

`APP_ENCRYPTION_KEY` encrypts stored tool-source credentials. If it may have leaked, replace
it without re-entering any credential:

1. Generate a new key: `openssl rand -base64 32`.
2. Set `APP_ENCRYPTION_KEY_PREVIOUS` to the old value and `APP_ENCRYPTION_KEY` to the new
   one, then redeploy. The app keeps working: it reads secrets written with either key.
3. Run `pnpm secrets:rotate` with the deployment's database environment
   (`pnpm secrets:rotate --dry-run` first shows what would change). It re-encrypts one row at
   a time, so it is safe to stop and run again. It never prints keys or secrets.
4. When it reports `remaining_on_previous=0`, remove `APP_ENCRYPTION_KEY_PREVIOUS` and
   redeploy. The old key can no longer read anything.

Exit codes: `0` every secret is on the new key; `1` some rows failed (listed by id) or remain;
`2` the keys are missing, invalid or the same. See
`specs/009-security-hardening/contracts/key-rotation.md`.

## Preview databases (Neon)

With the Neon integration, each Vercel preview gets its own database branch
(`preview/<git branch>`). The free plan allows 10, so closed PRs must not keep theirs.
`.github/workflows/neon-preview-cleanup.yml` deletes a PR's preview branch when the PR closes.
To turn it on, add a Neon API key as the repository secret `NEON_API_KEY` and the Neon project
id as the repository variable `NEON_PROJECT_ID`. Without them the workflow does nothing.

## Migrations

`pnpm db:generate` writes SQL to `drizzle/`. `pnpm build` first runs `scripts/migrate.mjs` (also `pnpm db:migrate`), which applies them over the unpooled URL. It is a no-op when no database URL is set, and on Vercel it runs only for production builds unless `MIGRATE_ON_PREVIEW=1`. The app never migrates on boot. Local development and tests apply the same SQL to an embedded PGlite database (`PGLITE_DIR`).

## Package manager

pnpm (version pinned in `package.json#packageManager`) is the package manager of record. Do not commit `package-lock.json` or `yarn.lock`.

# Deploying Persona Studio

## Vercel target

- Team: `decision-crafters-projects`, on the **Pro** plan (Fluid compute, Node.js 24, functions up to **800 s**).
- `app/api/chat/route.ts` keeps `maxDuration = 60` (plan.md constraint). Long work never runs in the chat request.
- `app/api/queues/knowledge-ingest/route.ts` (the private Vercel Queues consumer) may use up to 800 s; it uses `visibilityTimeoutSeconds: 600`, so a message is redelivered only after a consumer has had 10 minutes.
- Integrations: Neon Postgres (Vercel Marketplace) injects `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (or `POSTGRES_URL` and `POSTGRES_URL_NON_POOLING`, which the app accepts as aliases); a **private** Blob store injects `BLOB_READ_WRITE_TOKEN`.
- Secrets to add: `OLLAMA_API_KEY` (or the alias `OLLAMA_CLOUD_API_KEY`), `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY`. On Vercel the AI Gateway (embeddings) authenticates with `VERCEL_OIDC_TOKEN`; elsewhere set `AI_GATEWAY_API_KEY` or `EMBEDDING_MODEL=none`.

## Migrations

`pnpm db:generate` writes SQL to `drizzle/`. `pnpm build` first runs `scripts/migrate.mjs` (also `pnpm db:migrate`), which applies them over the unpooled URL. It is a no-op when no database URL is set, and on Vercel it runs only for production builds unless `MIGRATE_ON_PREVIEW=1`. The app never migrates on boot. Local development and tests apply the same SQL to an embedded PGlite database (`PGLITE_DIR`).

## Package manager

pnpm (version pinned in `package.json#packageManager`) is the package manager of record. Do not commit `package-lock.json` or `yarn.lock`.

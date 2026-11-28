# Research: One-click deploy

Decisions for [plan.md](./plan.md). Each gives the decision, why, and the alternatives.

## R1: Deploy Button parameters

- **Decision:** use the documented Vercel Deploy Button parameters ([source](https://vercel.com/docs/deploy-button/source), [environment variables](https://vercel.com/docs/deploy-button/environment-variables), checked 2026-11-28): `repository-url`, `project-name`, `repository-name`, `stores` (a URI-encoded JSON array), `env` (comma-separated keys), `envDescription` and `envLink`.
- **Why:** they create the stores and prompt for the keys inside Vercel's own import flow, which is what SC-002 requires.
- **Alternatives:**
  - `integration-ids` requires an integration by its OAuth app id, but doesn't create a store in one step.
  - `envDefaults` is for non-sensitive defaults only. Every value here is a secret or personal, so none is prefilled (FR-007).

## R2: The database

- **Decision:** `stores` item `{"type":"integration","integrationSlug":"neon","productSlug":"neon","protocol":"storage"}`.
- **Why:** these are the values Neon's own Vercel template uses (`neondatabase-labs/vercel-marketplace-neon`, README Deploy button, checked 2026-11-28). The Marketplace page confirms the integration slug `neon`. The database is created within the visitor's Vercel account, so there's no separate Neon sign-up. It injects `DATABASE_URL` and `DATABASE_URL_UNPOOLED`, or the `POSTGRES_*` aliases the app also accepts (docs/deploy.md).
- **Note:** that template uses the older parameter name `products`; the current docs name it `stores`. We use `stores`. The timed deploy confirms the database is created.
- **Alternatives:** Supabase or another Postgres. These were rejected because the app and its docs are built on Neon (plan.md of 001).

## R3: The file store

- **Decision:** `stores` item `{"type":"blob","access":"private"}`.
- **Why:** the app needs a private store (uploads use presigned URLs and OIDC; docs/deploy.md).
- **History:** the 2026-11-08 deploy check (`specs/001…/checklists/r6-release-check.md`) found that a store made with `vercel blob create-store` connects only `BLOB_READ_WRITE_TOKEN`, while one created and connected from the Storage tab adds `BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY`. Since then, the app shows a clear setup message when the key is missing.
- **Open:** whether a store created this way connects `BLOB_WEBHOOK_PUBLIC_KEY`, as one created from the Storage tab does. Without it, the upload routes answer `503 storage_not_configured`. The timed deploy (quickstart Q4) settles it. If the key is missing, the guide adds the one step: reconnect the store from the project's Storage tab.

## R4: The values to ask for

- **Decision:** `env=OLLAMA_API_KEY,BETTER_AUTH_SECRET,APP_ENCRYPTION_KEY,OWNER_EMAIL`, with:
  - `envDescription`: "Your Ollama Cloud API key, two random app secrets (one command each) and the owner's email. Every other setting is optional.";
  - `envLink`: the guide section `docs/deploy.md#deploy-with-the-button` on GitHub.
- **Why:** these are the minimum secrets in constitution II and 001 T115, plus `OWNER_EMAIL`. A public URL makes the first-run setup race real, so the email is asked for even though the app treats it as optional.
- **Secret commands, in the guide:**
  - `BETTER_AUTH_SECRET`: `openssl rand -base64 32`;
  - `APP_ENCRYPTION_KEY`: `openssl rand -base64 32` (32 bytes, base64, which the app's start-up check requires).
- **Alternatives:**
  - The app generates the secrets on first run: out of scope, since a change to secret handling would need its own review.
  - Prompting for `OLLAMA_CLOUD_API_KEY` too: no, it's an alias.

## R5: One source for the URL

- **Decision:** `lib/repo-url.ts` `deployUrl()` builds the full URL. The landing page (016 `LandingDeploy`) already uses it. A unit test reads the README, finds the button link, and checks that it equals `deployUrl("https://github.com/decision-crafters/Persona-Studio")`.
- **Why:** the README is static Markdown, and two hand-written long URLs would drift.
- **Alternatives:** generating the README section with a script was rejected as more machinery for one link.

## R6: The Vercel plan

- **Decision:** state that a **Pro** plan is required (clarified Q1, option A).
- **Why:** the knowledge-ingestion queue consumer sets `maxDuration = 800` seconds (`app/api/queues/knowledge-ingest/route.ts`), beyond Hobby's limit. Scheduled runs on Hobby are also late (docs/deploy.md).
- **Evidence later:** the timed deploy notes what happens on Hobby (quickstart Q6), so a later decision to support Hobby has facts.
- **Alternatives:** lowering the consumer's limit to fit Hobby. That was deferred: it needs a queue timeout change and large-upload testing.

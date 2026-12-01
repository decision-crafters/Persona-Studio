# Deploying Persona Studio

## Vercel target

- A Vercel team on the **Pro** plan (Fluid compute, Node.js 24, functions up to **800 s**).
- `app/api/chat/route.ts` keeps `maxDuration = 60` (plan.md constraint). Long work never runs in the chat request. A room turn may take up to 280 seconds (`maxDuration = 300` on its route): models that think before they write need it, and Stop still ends it.
- `app/api/queues/knowledge-ingest/route.ts` (the private Vercel Queues consumer) may use up to 800 s; it uses `visibilityTimeoutSeconds: 600`, so a message is redelivered only after a consumer has had 10 minutes.
- Integrations: Neon Postgres (Vercel Marketplace) injects `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (or `POSTGRES_URL` and `POSTGRES_URL_NON_POOLING`, which the app accepts as aliases); a **private** Blob store injects `BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY` and authenticates with Vercel OIDC. Uploads use presigned URLs (`handleUploadPresigned` + `uploadPresigned`), so no `BLOB_READ_WRITE_TOKEN` is needed; if one is set, the SDK uses it as a fallback. Connect the store from the project's **Storage** tab: a store made with `vercel blob create-store` may connect only `BLOB_READ_WRITE_TOKEN`, and without `BLOB_WEBHOOK_PUBLIC_KEY` the upload routes answer 503 `storage_not_configured`.
- `vercel.json` sets `"framework": "nextjs"`, so a project created with `vercel project add` or the CLI builds as Next.js (a project left on the "Other" preset serves 404s).
- Secrets to add: `OLLAMA_API_KEY` (or the alias `OLLAMA_CLOUD_API_KEY`), `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY`. On Vercel the AI Gateway (embeddings) authenticates with `VERCEL_OIDC_TOKEN`; elsewhere set `AI_GATEWAY_API_KEY` or `EMBEDDING_MODEL=none`.

## Deploy with the button

The README's **Deploy with Vercel** button (spec 018) sets up a new studio in one flow. It
works once the repository is public.

**Requires a Vercel Pro plan.** The knowledge-ingestion queue consumer runs for up to 800
seconds (`app/api/queues/knowledge-ingest/route.ts`), beyond the Hobby plan's limit. On
Hobby, scheduled runs can also start up to about 15 minutes late (see Scheduled runs).

**What it creates** inside your Vercel account:

- a **Neon Postgres** database (Vercel Marketplace), which adds `DATABASE_URL` and
  `DATABASE_URL_UNPOOLED`. You don't need a separate Neon account. The first build applies
  the database schema;
- a **private Blob store** for uploaded knowledge files.

**What it asks for** (the four values only you have; none is prefilled):

| Variable             | What it is                                                                                      | How to get it                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `OLLAMA_API_KEY`     | Your model provider key (Ollama Cloud, the default)                                             | Create one in your Ollama account at [ollama.com/settings/keys](https://ollama.com/settings/keys) |
| `BETTER_AUTH_SECRET` | Signs owner sessions                                                                            | `openssl rand -base64 32`                                                                         |
| `APP_ENCRYPTION_KEY` | Encrypts stored tool-source credentials (32 bytes, base64)                                      | `openssl rand -base64 32`                                                                         |
| `OWNER_EMAIL`        | The only address allowed to finish first-run setup, so nobody else can claim a public URL first | Your email                                                                                        |

**Making the two secrets.** You create them yourself: each is 32 random bytes, written in
base64. Run one of these twice, once for `BETTER_AUTH_SECRET` and once for
`APP_ENCRYPTION_KEY`; the two must differ.

- **macOS or Linux (Terminal):** `openssl rand -base64 32`
- **Windows (PowerShell):**
  `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)`
- **Anywhere with Node.js:**
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`

Each prints one line of about 44 characters ending in `=`. Paste it into the field as it is.

Keep the two secrets somewhere safe. Changing `APP_ENCRYPTION_KEY` later needs
`pnpm secrets:rotate` (see Replacing the encryption key).

**After the first deploy:**

1. Open the deployment and complete first-run setup with the owner email.
2. Create a persona, upload a document in its Knowledge tab, and ask about it. The answer
   cites the document.

**If an upload says "File uploads aren't set up: BLOB_WEBHOOK_PUBLIC_KEY is missing":** the
Blob store didn't connect its webhook key. Open the project's **Storage** tab, open the Blob store, and connect it to the project
again (all environments), then redeploy. This adds `BLOB_STORE_ID` and
`BLOB_WEBHOOK_PUBLIC_KEY`.

Everything else (other model providers, embeddings, scheduled runs, tool sign-in apps, the
public demo) is optional and described below.

**Importing without the button:** import the repository from the Vercel dashboard, add Neon
from the Marketplace, create a private Blob store from the Storage tab, and set the four
variables above yourself.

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

## Artifacts

Artifact files (spec 011) live in the same private Blob store as knowledge snapshots. No new
secret is required.

`ARTIFACT_MAX_PER_PERSONA` (optional, default 200) caps how many artifacts one persona can
hold. Uploading a file or saving a new text version also counts toward
`RATE_LIMIT_ARTIFACT_UPLOADS_PER_HOUR` (optional, default 50).

## Scheduled runs

Personas can run on a schedule (spec 012). A scheduler calls one route, the **tick**, every 15
minutes. The tick starts the runs that are due, expires approvals past their deadline,
retries webhook deliveries that failed, and runs the daily Google Drive knowledge checks
(spec 006). Drive needs no environment variables of its own: it connects as a tool source
from the persona's Tools tab. Without the tick, **Check now** in the Knowledge tab still
works.

### Turn it on

Set `CRON_SECRET` to a random value of at least 16 characters, for example the output of
`openssl rand -hex 32`. Until it is set, the tick answers `503 not_configured`, the
Schedules tab says scheduled times won't run, and only **Run now** starts runs. Never commit
the value.

### On Vercel

`vercel.json` declares the tick:

```json
{
  "schedules": {
    "tick": { "schedule": "*/15 * * * *", "path": "/api/schedules/tick" }
  }
}
```

Vercel sends `Authorization: Bearer $CRON_SECRET` with each call. If your account doesn't
support `schedules` yet, use the legacy form instead:

```json
{ "crons": [{ "path": "/api/schedules/tick", "schedule": "*/15 * * * *" }] }
```

Legacy crons call the route with `GET`. The route accepts `GET` and `POST`, with the same
secret check and the same effect.

On the Hobby plan a scheduled job can start up to about 15 minutes after its time. Add the
15-minute tick interval and a run can start **up to about 30 minutes late**. A run is never
started twice for the same time, and missed times aren't caught up in a burst.

### Self-hosting

Any scheduler works. Send this request at least every 15 minutes:

```sh
curl -fsS -X POST "https://your-app.example.com/api/schedules/tick" \
  -H "Authorization: Bearer $CRON_SECRET"
```

The route reads no body or query string and answers with counts only. A wrong or missing
token gets `401`.

### Limits

- `RATE_LIMIT_SCHEDULED_RUNS_PER_HOUR` (default 30) caps scheduled runs per owner per hour.
  It is separate from the chat limit, so schedules never use up your own replies. A run
  over the limit is skipped with the reason "rate limited".
- Each schedule also has its own daily cap. A schedule pauses itself after 3 failed runs in
  a row.
- `RATE_LIMIT_WEBHOOK_TESTS_PER_HOUR` (default 10) and
  `RATE_LIMIT_SCHEDULE_PROPOSALS_PER_DAY` (default 20) limit the webhook **Test** button and
  persona-proposed schedules.

### Webhooks

A schedule can send results to a webhook: when a run completes, fails, or needs your
approval. The request goes to a public `https` address only, with no redirects and an 8-second
timeout. Anything other than a `2xx` response is retried on the next 3 ticks, then marked
failed.

```http
POST {your URL}
Content-Type: application/json
User-Agent: PersonaStudio-Webhook/1
X-Persona-Studio-Signature: t=1794220800,v1=<hex HMAC-SHA256>
```

The body is JSON with `event` (`completed`, `needs_you` or `failed`), `persona`, `schedule`,
`status`, `reason`, `deadline`, `runUrl`, `at` and `text`, a one-line message. If the schedule
sends summaries, the body also has `summary`, the first 500 characters of the reply. It never
contains knowledge passages or tool results.

**Slack.** Use an incoming webhook URL. Slack shows the `text` field as the message.

**Discord.** Add `/slack` to the end of the webhook URL
(`https://discord.com/api/webhooks/{id}/{token}/slack`). Discord's Slack-compatible endpoint
shows the `text` field. The plain Discord URL expects a `content` field and rejects the body.

Slack and Discord display the message but don't check the signature. A receiver of your own
should check it.

**Your own receiver.** The signing secret is shown once when you add the webhook. To verify a
request, compute an HMAC-SHA256 with that secret over `{t}.{raw body}`, compare it with `v1`
in constant time, and reject old timestamps:

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

export function verify(rawBody: string, header: string, secret: string) {
  const parts = Object.fromEntries(
    header.split(",").map((kv) => kv.split("=") as [string, string]),
  );
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = createHmac("sha256", secret)
    .update(`${t}.${rawBody}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1 ?? "");
  return a.length === b.length && timingSafeEqual(a, b);
}
```

Use the raw request body exactly as received. Parsing and re-serialising the JSON changes the
bytes and breaks the signature.

## Durable runs (research and room runs)

Research runs (spec 007) and room runs (spec 003) use the Workflow SDK as a durable run
engine: a run survives restarts, waits for approvals and can be stopped. No setting is
needed:

- **On Vercel**, the engine uses Vercel's managed Workflow service.
- **In development and tests**, it uses the Local World, which keeps its data in
  `.workflow-data/` (ignored by git).
- **Self-hosting:** to keep run state in your own Postgres, set
  `WORKFLOW_TARGET_WORLD=@workflow/world-postgres`. It uses `DATABASE_URL`, so there's no
  new secret.

The engine adds its own routes under `/.well-known/workflow/` (outside the sign-in
redirect).

**Restarts.** `instrumentation.ts` starts the engine when the server boots. Off Vercel, that
is what resumes runs a restart interrupted: the Local World and the Postgres World re-queue
active runs only when started, and a member turn cut off mid-reply counts as failed rather
than running twice. Run one server process per Local World data directory; with the Postgres
World and several processes, set `WORKFLOW_POSTGRES_JOB_LOCK_STALE_SECONDS`.

**Self-hosting: block the flow route first.** Off Vercel, the engine's
`POST /.well-known/workflow/v1/flow` route has **no authentication**: anyone who can reach
it can forge or replay a run's steps. The engine delivers to it over loopback, so:

1. Block external requests to `/.well-known/workflow/v1/flow` at your reverse proxy,
   ingress or firewall. Loopback delivery never passes through that layer.
2. Then set `WORKFLOW_FLOW_ROUTE_PROTECTED=1`. Until you do, a self-hosted production
   deployment refuses to start research runs, room runs and model benchmark runs, and says why.

Self-hosted run state (step inputs and results) is stored **unencrypted** in your
database; it never includes model keys or tool credentials (they stay in the steps), but
protect the database and its backups. On Vercel, the engine authenticates and encrypts its
traffic itself, and neither step is needed.

### Search tools, limits and defaults

- **Search tools** are the persona's own tool sources: Tavily
  (`https://mcp.tavily.com/mcp/`) or Firecrawl (`https://mcp.firecrawl.dev/v2/mcp`), each
  with the owner's API key in the Tools tab
  ([walkthrough](connecting-mcp-servers.md#using-a-search-service-for-research)). Research
  adds no deployment secret.
- **Defaults:** 5 searches (1–20) and 10 pages (1–40) per run; one active run per persona;
  `RATE_LIMIT_RESEARCH_RUNS_PER_HOUR` (default 10) runs started per hour.
- **Failures:** a rate-limited search (HTTP 429) is retried after 30 s; a refused key (401,
  402, 403) fails the run at once; an unreachable service is retried and fails the run on
  the fourth try. A retried try doesn't count against the search limit.
- **Stop:** cooperative first; a run still going 60 s after Stop is cancelled through the
  engine and marked stopped, with a brief from its notes.
- **Pages** are fetched through the same address guard as knowledge URLs (public HTTPS only)
  and stored as text snapshots in Blob storage under `research/`; deleting a run or its
  persona deletes them.

## Model benchmarks

Settings → Models benchmarks one model at a time on the durable run engine (the same one as
research and room runs, so the self-hosting rules above apply, including the flow-route
guard). No new secret: it uses the providers already configured.

- `RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR` (default 3) caps benchmark runs per owner. It's
  separate from the chat limit.
- Each run makes about 10 model calls and at most 15, with synthetic content only.
- `pnpm benchmark:models <model-id> … [--out report.md]` runs the same checks from a shell
  with the environment's keys (it reads `.env.local` when present) and writes a Markdown
  report; it stores nothing. Exit codes: 0 all core checks pass, 1 a core check failed,
  2 a key is missing or a core check errored.
- **In GitHub Actions (optional, not set up yet).** To run benchmarks from GitHub, add an
  `OLLAMA_API_KEY` repository secret and save this as
  `.github/workflows/benchmark-models.yml`. It runs only when started by hand from the
  Actions tab (no schedule, no pull requests), does nothing without the secret, and uploads
  the report as an artifact.

```yaml
name: Model benchmarks

# 017 (FR-013): started by hand only. No schedule and no pull_request triggers, so
# benchmarks never spend model calls unless the owner asks for them.
on:
  workflow_dispatch:
    inputs:
      models:
        description: "Model ids, space-separated (for example: ollama:deepseek-v4.1-flash ollama:glm-5.3-flash)"
        required: true
        default: "ollama:deepseek-v4.1-flash"

permissions:
  contents: read

jobs:
  benchmark:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      # The owner's Ollama Cloud key, from a repository secret. Never printed.
      OLLAMA_API_KEY: ${{ secrets.OLLAMA_API_KEY }}
      MODELS: ${{ inputs.models }}
    steps:
      - name: Skip without a key
        if: env.OLLAMA_API_KEY == ''
        run: echo "::notice::Add the OLLAMA_API_KEY repository secret to run model benchmarks. Nothing was run."
      - uses: actions/checkout@v4
        if: env.OLLAMA_API_KEY != ''
      - uses: pnpm/action-setup@v4
        if: env.OLLAMA_API_KEY != ''
      - uses: actions/setup-node@v4
        if: env.OLLAMA_API_KEY != ''
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
        if: env.OLLAMA_API_KEY != ''
      # The model ids come from the input as one environment variable, split by the shell,
      # so no input text is pasted into the script itself.
      - name: Benchmark
        if: env.OLLAMA_API_KEY != ''
        run: |
          # shellcheck disable=SC2086
          pnpm benchmark:models $MODELS --out benchmark-report.md
      - uses: actions/upload-artifact@v4
        if: always() && env.OLLAMA_API_KEY != ''
        with:
          name: model-benchmark-report
          path: benchmark-report.md
          retention-days: 30
          if-no-files-found: ignore
```

## Public demo

The no-signup **Try it** sandbox (`/try`, spec 016) is off until the owner turns it on in
**Settings → Public demo**. It answers with scripted replies over synthetic documents and
reads none of the owner's data. Its one tool searches Microsoft Learn
(`https://learn.microsoft.com/api/mcp`, no account) after the visitor approves.

- **Visitors and limits.** Each visitor is counted by a hash of their address with a salt
  that changes daily; the address itself is never stored. On Vercel the address comes from
  `X-Forwarded-For`, which the platform sets. When self-hosting, set
  `DEMO_TRUST_FORWARDED_FOR=1` only behind a proxy that sets that header itself. Without
  it, every visitor shares one limit, so the per-visitor limit acts as a second total.
- **Limits** (environment variables, defaults in brackets): `DEMO_RATE_MESSAGES_PER_HOUR`
  (20) and `DEMO_RATE_LOOKUPS_PER_HOUR` (5) per visitor; `DEMO_RATE_MESSAGES_PER_DAY` (500)
  and `DEMO_RATE_LOOKUPS_PER_DAY` (100) in total. Counters live in `demo_rate_counters` and
  are cleaned up as they're written.
- **Outbound requests.** The deployment calls `learn.microsoft.com` for approved lookups
  only, through the same outbound guards as tool sources.
- **The landing page.** It shows a **Try it** button while the demo is on. Set
  `NEXT_PUBLIC_REPO_URL=https://github.com/<owner>/<repo>` once the repository is public to
  show the GitHub links and a **Deploy with Vercel** button; any other value is ignored.
- **The demo video.** `pnpm demo:record` regenerates `public/demo/demo.webm` and
  `poster.png` from the repository: it starts the app on the mock model with fresh example
  data, records the six moments, and fails if the video is outside 30–45 s or over 4 MB.
  Run it on a free port, for example `E2E_PORT=3197 pnpm demo:record`.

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

## Forgotten password

See [Getting back into your studio](account-recovery.md).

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

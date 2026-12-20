# Persona Studio

Persona Studio lets you build AI personas that answer from their own knowledge, cite the
passages they used, and ask before they do anything. You own the deployment: one owner,
your database, your model provider.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdecision-crafters%2FPersona-Studio&project-name=persona-studio&repository-name=persona-studio&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%2C%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D&env=OLLAMA_API_KEY%2CBETTER_AUTH_SECRET%2CAPP_ENCRYPTION_KEY%2COWNER_EMAIL&envDescription=Your%20Ollama%20Cloud%20API%20key%2C%20two%20random%20app%20secrets%20%28one%20command%20each%29%20and%20the%20owner%27s%20email.%20Every%20other%20setting%20is%20optional.&envLink=https%3A%2F%2Fgithub.com%2Fdecision-crafters%2FPersona-Studio%2Fblob%2Fmain%2Fdocs%2Fdeploy.md%23deploy-with-the-button)

One click deploys your own studio on Vercel: it creates the database and file storage and
asks for your model key, two app secrets and your email (Vercel Pro plan required). See
[Deploy with Vercel](#deploy-with-vercel).

> **Status: pre-release.** Persona Studio is MIT-licensed open source under active
> development toward a first release (v0.1.0). Expect breaking changes.

## What it does today

- **Grounded, cited answers.** Add documents or URLs to a persona's knowledge; answers cite
  the passages they came from, and the persona says so honestly when its knowledge doesn't
  cover a question.
- **Saved conversations.** Return to a chat by its address; citations survive source changes.
- **An approval card for every tool call.** Personas can use tools from MCP servers you add
  in the Tools tab. Each call — read or write — waits for your approval on a card, and runs at
  most once. Write and unknown tools are flagged on the card.
- **MCP tool sources, including OAuth.** Connect a remote MCP server with a header token or
  with "Sign in with {provider}" (OAuth with PKCE), with sign-out and revocation. See
  [Connecting MCP servers](docs/connecting-mcp-servers.md).
- **Google Drive knowledge.** Add Drive files or folders to a persona's knowledge through
  Google's Drive MCP server. Each addition waits for your confirmation, answers link back to
  the file, and checks keep it in step as files change. You can also save replies as new
  Drive documents, one confirmed file at a time; a persona can only propose one. See
  [Google Drive](docs/connecting-mcp-servers.md#google-drive).
- **Private memory you control.** Personas propose memories; nothing is saved until you
  accept it, and you can edit or delete any memory.
- **Setup and portability.** Quick create, persona import and export
  ([persona file format](docs/persona-format.md)), a read-only Versions tab and permanent
  delete.
- **Schedules.** Put a persona on a schedule, and it runs while you're away. Tool calls
  still wait for your approval in a Runs inbox. See [Schedules and runs](#schedules-and-runs).
- **Rooms.** Put 2–5 personas in one room and hear each answer from its own knowledge,
  then draft an outcome you accept or hold. Off by default; turn it on in Settings. See
  [Rooms](#rooms).
- **Research runs.** Ask a persona to research a question: it searches, reads pages and
  writes a brief where every claim cites a checked quote. See [Research runs](#research-runs).
- **Artifacts.** One place for the files and notes your personas produce: upload files, write
  notes, save a reply or a research brief, and approve a persona's proposed file before it's
  kept, with versions and sources.
- **Model choice.** Ollama (Cloud or self-hosted) by default, or any OpenAI-compatible chat
  endpoint, chosen in Settings. [Model benchmarks](#model-benchmarks) compare models on the
  studio's own tasks before you pick a default.
- **Security hardening.** Outbound requests pinned to checked addresses, encrypted secrets
  with key rotation, rate limits, redacted logs. See [SECURITY.md](SECURITY.md).

The studio lives under `/studio`.

## Schedules and runs

A persona's **Schedules** tab sets when it runs: once, every few hours, daily, on weekdays or
weekly, in your time zone. A run is a fresh conversation with the schedule's instructions,
answered from the persona's knowledge with citations, like any chat.

- **Approvals still apply.** A tool call in a run pauses with a deadline (24 hours by
  default) and waits in the **Runs inbox**; the sidebar shows how many runs need you. Approve
  or decline there. Nothing runs after the deadline. Write and unknown tools always wait.
- **Pre-approving read tools** lets one schedule use chosen read-only tools without a card.
  It is switched off until the owner's review of that change is recorded.
- **Bounded.** Each schedule has a daily cap, runs have a step limit and a time limit, missed
  times aren't caught up in a burst, and a schedule pauses itself after 3 failures in a row.
- **Continuity.** A persona sees its previous run's summary and its own note for the next
  run, which you can edit on the run's banner until that run starts. It can also propose a
  schedule in a chat; you accept, edit or reject it.
- **Goal mode** repeats a schedule until the persona reports the goal met, within a maximum
  you set (1–20 runs) and an optional end date.
- **Webhooks** can send a run's result to Slack, Discord or your own endpoint, signed.

Scheduled times need `CRON_SECRET` and a scheduler calling the tick every 15 minutes. On
Vercel's Hobby plan a run can start up to about 30 minutes late. See
[Scheduled runs](docs/deploy.md#scheduled-runs) in the deploy guide.

## Rooms

Turn on **Rooms** in Settings, then create a room with 2–5 of your personas. Each message
starts a **round**: every member replies under its own name, from its own knowledge, with
its own citations and tools.

- **Round styles.** _Independent_ (the default): members answer without seeing each other's
  replies from the same round, so you get separate views. _In turn_: members reply one
  after another, each seeing the replies before it. The style applies from the next round.
- **Discuss** runs another round on the room's last message, so members can respond to each
  other. **Name a member** (the @ buttons) and only that member replies.
- **Replies take up what was said** (Room settings; on for new rooms). When members
  discuss or answer in turn, each opens with which reply it responds to and restates its
  point. You see that as a label, and the reply's author can correct it. A valid opening
  shows the form was followed, not that the persona understood. A member with no sources of
  its own may ask or concede, not assert. After separate answers the room suggests Discuss.
- **Facilitator** (optional): one member opens and closes each round. It has no extra
  powers.
- **Approvals still apply.** A member's tool call waits for your approval on its own card;
  the other members carry on, and the round waits for the card only when a later member
  needs that reply.
- **Outcomes.** Ask a member to draft the room's outcome: a summary, each member's position,
  and whether they agree. Nothing is kept until you accept it, and accepting changes nothing
  else (no memory, persona, knowledge, tool or schedule). Accepted outcomes are numbered
  revisions that never change.
- **HOLD.** When members disagree, agreement is unclear or the drafter isn't confident, the
  draft is held: you can accept it only with a note saying how you resolved it.
  Disagreement is judged from the latest independent round, where members couldn't
  influence each other.
- **Managing a room.** Rename it, change its members (not during a round) or delete it.
  Deleting a room deletes its conversation, rounds and outcomes, never the personas.
  Deleting a persona removes it from rooms and keeps its earlier replies. Persona files
  never include room content.

- **Room runs.** Give a room a goal and its members work on it round after round without
  you, within limits you set (rounds, minutes, tokens), then draft an outcome for you to
  accept, edit or discard. You can leave and come back, write in the room (your message
  joins the members' next turns), or Stop. While you type, no new turn starts. A tool call
  pauses the whole run until you approve or decline its card, from the room or the Runs
  inbox, before a deadline (24 hours by default). The facilitator can end a run by
  reporting the goal met at the close of a round; no other reply can end or steer it.
  Past runs are listed with how each ended.
- **Room schedules.** A room's Schedules section starts a run at set times, with a goal
  and run limits. A busy room skips that time; a deleted room or Rooms off pauses the
  schedule.

Turning Rooms off hides rooms without deleting them, and ends a run that's going.

## Research runs

Open a persona's **Research** page (the link is in the chat header), ask a question, and the
persona researches it over several steps: it searches, reads pages, notes quotes, and writes
a **brief** in which every claim cites a quote checked against the page it came from.

- **A web search tool first.** Add [Tavily or Firecrawl](docs/connecting-mcp-servers.md#using-a-search-service-for-research)
  in the persona's Tools tab with your API key and turn its search tool on. Without one, the
  Research page says what to add. No new deployment secret is needed.
- **Your consent, per run.** A search tool asks for a card, so you allow it for the run:
  "Allow up to N calls to `<tool>` in this run". Its saved setting doesn't change.
- **Limits.** Each run has a search limit (default 5, up to 20) and a page limit (default
  10, up to 40), and stops at them. A persona runs one research run at a time, and a
  workspace starts at most 10 an hour (`RATE_LIMIT_RESEARCH_RUNS_PER_HOUR`).
- **Watch and stop.** The run page shows each step as it happens. **Stop** ends the run after
  its current step, with the brief so far; a run still going a minute later is cancelled.
- **When a search tool fails** (a bad key, no quota, a service that stays down), the run
  fails with a message naming the tool and keeps what it found.
- **Keep what's useful.** Under a brief, add each cited page to the persona's knowledge, one
  at a time, or reject it. **Save to Drive** saves the brief with its sources as a new
  Google Drive document after you confirm it.
- **History.** The Research page lists past runs, newest first; delete one with
  confirmation. Sources you added to knowledge stay.
- **Optional helpers** (each waits for the owner's review before it can be used): a
  **fallback reader** (`firecrawl_scrape`, `tavily_extract`) for pages the built-in reader
  can't read, and a **source finder** (`tavily_research`, `firecrawl_agent`) that suggests
  pages. Both spend the service's credits; only the pages a finder suggests are used.

Runs use a durable run engine: see [Durable runs](docs/deploy.md#durable-runs-research) for
self-hosting.

## Model benchmarks

Pick models on evidence. **Settings → Models** benchmarks one model at a time on Persona
Studio's own tasks: a cited answer, an honest "my sources don't cover that", ignoring an
instruction planted in a document, a tool call followed by a second step, unused tool fields
sent as `null`, stopping at an approval, an outcome draft, and a memory proposal.

- **Runs in the background.** About 10 model calls per run (at most 15), on the same durable
  engine as research and room runs, so you can leave the page. Synthetic content only; a run
  never touches your personas, memory, tools or outcomes.
- **Compare and track.** Each model's latest run sits side by side, with each check's result
  and time, and a note when a check started or stopped passing since that model's last run.
  History keeps earlier runs; delete one with confirmation.
- **Make default.** Set the workspace default from a model's results. If the model failed a
  core check, you're told which and asked to confirm.
- **Limits.** Benchmarks have their own allowance (`RATE_LIMIT_BENCHMARK_RUNS_PER_HOUR`,
  default 3) and never use your chat limit.
- **From the command line.** `pnpm benchmark:models <model-id> … [--out report.md]` runs the
  same checks with the keys in your environment and writes a Markdown report. It exits 1 when
  a core check fails and 2 when a key is missing or a core check errors. To run it from GitHub Actions
  later, see [Model benchmarks](docs/deploy.md#model-benchmarks) for a ready-made, manual-only
  workflow.

## Public demo

A public **Try it** page, `/try`, lets visitors chat with one synthetic docs-guide persona
without signing up. It's **off** until you turn it on in **Settings → Public demo**.

- **Nothing of yours is reachable.** The demo uses scripted replies over its own example
  documents: no model provider, no token cost, and none of your personas, knowledge, memory
  or tools.
- **One approved lookup.** Questions about Microsoft products can search
  [Microsoft Learn](https://learn.microsoft.com), only after the visitor approves the card.
- **Nothing kept.** The conversation stays in the visitor's browser. The server stores only
  rate-limit counters, keyed by a daily-salted hash of the address.
- **Limits.** Per visitor, 20 messages and 5 lookups an hour; in total, 500 messages and 100
  lookups a day. Change them with `DEMO_RATE_MESSAGES_PER_HOUR`,
  `DEMO_RATE_LOOKUPS_PER_HOUR`, `DEMO_RATE_MESSAGES_PER_DAY` and `DEMO_RATE_LOOKUPS_PER_DAY`.
- **On the landing page.** A Try it button appears while the demo is on. A short demo
  video, regenerated with `pnpm demo:record`, shows the studio. A **Deploy with Vercel**
  button appears once `NEXT_PUBLIC_REPO_URL` is set to the public repository.

See [Public demo](docs/deploy.md#public-demo) for self-hosting notes.

## Design

[`DESIGN.md`](DESIGN.md) is the design reference, in the
[design.md](https://github.com/google-labs-code/design.md) format. Its front matter holds the
tokens: colours, type, spacing, corner radii, motion and components. The prose explains how
to use them: voice, layout, the persona colour (identity marks only) and the do's and don'ts.

- **Tokens are generated.** `pnpm design:tokens` writes `app/design-tokens.css` and
  `lib/design/token-values.ts` from `DESIGN.md`. Change a token in `DESIGN.md`, never in the
  generated files.
- **The check runs in CI.** `pnpm design:check` fails on a missing or out-of-order section,
  a reference that doesn't resolve, text below 4.5:1 contrast for its role, generated files
  that differ from `DESIGN.md`, a colour literal in `app/globals.css` or `components/**/*.tsx`
  that isn't a token or a documented exception, a missing `layout.content` token, mockup
  files that leave the type, spacing, radius or content-width tokens, and a generated
  variable redefined by hand. Each problem is reported as `file:line rule — message`.
- **The audit.** `pnpm design:audit` lists every hardcoded value in the stylesheet and
  components, with the nearest token, in `specs/015-design-polish/audit.md`. It exits 1
  when a finding is not a documented exception.

## Coming soon

- **Book writing** (spec 008): chapters drafted from research or a story bible, every change
  approved.

See the [roadmap](.specify/memory/roadmap.md) for the full plan.

## Screenshots

Taken with the synthetic example personas in [`examples/`](examples/) and the test model.
Regenerate them with `pnpm screenshots`.

**The studio**: your personas, each with its own voice and knowledge.

![The persona library with three example personas](docs/images/studio.png)

**A cited answer**: every claim links to the passage it came from.

![A reply citing a passage, with the passage open beside it](docs/images/cited-answer.png)

**An approval card**: a tool runs only after you approve the exact request.

![A card asking to run a read tool, with Approve and Decline](docs/images/approval-card.png)

**A memory proposal**: nothing is remembered until you accept it.

![A card proposing to remember a stated preference](docs/images/memory-proposal.png)

**A schedule**: a persona runs on its own, and its runs are listed with their outcome.

![The Schedules tab with a weekday schedule and a completed run](docs/images/schedules.png)

## Quickstart

Requirements: Node.js 24 and pnpm.

```bash
pnpm install
cp .env.example .env.local   # fill in the required values
pnpm dev
```

With `DATABASE_URL` empty, the app uses an embedded PGlite database, and uploads go to a
local folder, so you only need a model key to try it locally. Open
http://localhost:3000 and complete first-run setup to create the owner account.

For production on Vercel (Neon Postgres, private Blob store, queues), follow
[docs/deploy.md](docs/deploy.md).

**Forgot your password?** Run `pnpm owner:reset-password`. On an https site with
[Resend](https://resend.com) set up, you can also reset it by email from the sign-in page
(on Vercel, only the production deployment sends email, never a preview). While signed
in, you can change it in **Settings → Account**. See [Getting back into your studio](docs/account-recovery.md).

### Deploy with Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdecision-crafters%2FPersona-Studio&project-name=persona-studio&repository-name=persona-studio&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%2C%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D&env=OLLAMA_API_KEY%2CBETTER_AUTH_SECRET%2CAPP_ENCRYPTION_KEY%2COWNER_EMAIL&envDescription=Your%20Ollama%20Cloud%20API%20key%2C%20two%20random%20app%20secrets%20%28one%20command%20each%29%20and%20the%20owner%27s%20email.%20Every%20other%20setting%20is%20optional.&envLink=https%3A%2F%2Fgithub.com%2Fdecision-crafters%2FPersona-Studio%2Fblob%2Fmain%2Fdocs%2Fdeploy.md%23deploy-with-the-button)

One click clones the repository into your Git account and, inside Vercel:

- creates a **Neon Postgres** database and a **private Blob store** for the project. You
  don't need a separate Neon account;
- asks for four values: your **Ollama Cloud API key**, two random app secrets
  (`BETTER_AUTH_SECRET` and `APP_ENCRYPTION_KEY`, one `openssl` command each) and the
  **owner's email**, the only address allowed to finish first-run setup.

Requires a Vercel **Pro plan**. See [Deploy with the button](docs/deploy.md#deploy-with-the-button)
for the commands, what each value protects, and what to do after the first deploy.

**Importing without the button:** add Neon from the Marketplace, and create the Blob store
from the project's **Storage** tab (Create Database → Blob → Private) so it connects
`BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY`. A store made with
`vercel blob create-store` may connect only a read-write token, and uploads then stop with a
setup message until the webhook key is present.

## Environment variables

All variables are listed with comments in [.env.example](.env.example). The main ones:

| Variable                                                                            | Required                | Purpose                                                                                                                                                         |
| ----------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OLLAMA_API_KEY`                                                                    | yes (with Ollama Cloud) | Model provider key (server only)                                                                                                                                |
| `BETTER_AUTH_SECRET`                                                                | yes                     | Session signing (`openssl rand -base64 32`)                                                                                                                     |
| `APP_ENCRYPTION_KEY`                                                                | yes                     | Encrypts stored tool-source credentials                                                                                                                         |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED`                                             | production              | Neon Postgres (empty = local PGlite)                                                                                                                            |
| `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY`                                          | production              | Private Vercel Blob store                                                                                                                                       |
| `OWNER_EMAIL`                                                                       | recommended             | Only this email may complete first-run setup                                                                                                                    |
| `RESEND_API_KEY`, `ACCOUNT_EMAIL_FROM`                                              | optional                | Password reset by email, https sites only ([details](docs/account-recovery.md#password-reset-by-email))                                                         |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL`                                                   | optional                | Model endpoint and default model                                                                                                                                |
| `OPENAI_COMPATIBLE_BASE_URL`, `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_NAME` | optional                | An OpenAI-compatible chat endpoint                                                                                                                              |
| `EMBEDDING_MODEL`, `AI_GATEWAY_API_KEY`, `EMBEDDING_BASE_URL`                       | optional                | Embeddings (`none` = full-text only)                                                                                                                            |
| `INGESTION_MODE`, `KNOWLEDGE_MAX_*`, `RATE_LIMIT_*`                                 | optional                | Ingestion mode and limits                                                                                                                                       |
| `TOOL_OAUTH_CLIENT_ISSUER`, `TOOL_OAUTH_CLIENT_ID`, `TOOL_OAUTH_CLIENT_SECRET`      | optional                | One OAuth app for a provider that can't self-register, such as Google ([details](docs/connecting-mcp-servers.md#a-deployment-wide-app))                         |
| `WORKFLOW_TARGET_WORLD`                                                             | optional                | Self-hosting: `@workflow/world-postgres` keeps durable run state in your Postgres ([details](docs/deploy.md#durable-runs-research))                             |
| `WORKFLOW_FLOW_ROUTE_PROTECTED`                                                     | self-hosting            | Set to `1` once `/.well-known/workflow/v1/flow` is blocked from outside; research runs are refused until then ([details](docs/deploy.md#durable-runs-research)) |
| `CRON_SECRET`                                                                       | optional                | Lets the scheduler start scheduled persona runs (spec 012)                                                                                                      |
| `DEMO_RATE_*`, `DEMO_TRUST_FORWARDED_FOR`                                           | optional                | The public demo's limits, and (off Vercel) whether to trust `X-Forwarded-For` ([details](docs/deploy.md#public-demo))                                           |
| `NEXT_PUBLIC_REPO_URL`                                                              | optional                | The public repository (`https://github.com/<owner>/<repo>`): shows GitHub links and Deploy with Vercel                                                          |

Never commit real values.

## Tech stack

Next.js 16, the AI SDK, Ollama and OpenAI-compatible endpoints, Neon Postgres with Drizzle
(PGlite locally), Better Auth (single owner), Vercel Blob, Vitest and Playwright.

## Project history

This repository starts from a cleaned copy of the private development history, so issue and pull request references written before the public release (for example `#246` in older commit messages, specs or the roadmap) point to that private history, not to this repository's issues.

## Contributing and security

- [CONTRIBUTING.md](CONTRIBUTING.md) — how changes are specced, reviewed and merged.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- [SECURITY.md](SECURITY.md) — report vulnerabilities privately, never in a public issue.
- [CHANGELOG.md](CHANGELOG.md)
- [examples/](examples/) — synthetic personas to import.

## License

[MIT](LICENSE). Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

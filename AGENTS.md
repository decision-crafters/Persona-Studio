# Persona Studio: agent instructions

Project principles: `.specify/memory/constitution.md` (v1.0.1). Specs live under `specs/`.

Roadmap: `.specify/memory/roadmap.md` (spec ledger and stages, managed by the Spec Roadmap extension). To
resume work, read the handoff packet first: `specs/001-grounded-persona-chat/handoff.md`
(its §4 has the order of work, and the log at the end has the latest state and test
baselines). Spec Kit commands are installed for Claude Code (`/speckit-*` skills, default)
and opencode (`/speckit.*` commands). Pass `SPECIFY_FEATURE_DIRECTORY=specs/<NNN-name>` and
`SPECIFY_FEATURE_NO_PERSIST=1` instead of rewriting the tracked `.specify/feature.json`.

## Commands

Use pnpm 12.3.4 (`npx -y pnpm@12.3.4 <script>` if the global pnpm is older).

| Task            | Command                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dev server      | `pnpm dev` (embedded PGlite in `.pglite` when no `DATABASE_URL`)                                                                                                       |
| Checks CI runs  | `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm design:check`, `pnpm design:audit`, `pnpm test:unit`, `pnpm test:integration`, `pnpm build`, `pnpm test:e2e` |
| One e2e spec    | `pnpm exec playwright test tests/e2e/<spec>.ts --project desktop` (set `E2E_PORT` if 3100 is taken locally)                                                            |
| Migrations      | `pnpm db:generate` after editing `lib/server/db/schema.ts`; name the file, keep the journal tag in sync                                                                |
| Fake MCP server | `pnpm mcp:fake [port]` (`FAKE_MCP_OAUTH=1` for an OAuth-protected one)                                                                                                 |
| Threat model    | `pnpm threat-model:status` (`--release` for the release gate)                                                                                                          |
| Key rotation    | `pnpm secrets:rotate` (new key in `APP_ENCRYPTION_KEY`, old in `APP_ENCRYPTION_KEY_PREVIOUS`)                                                                          |
| Owner password  | `pnpm owner:reset-password` (run by the owner in a terminal; prompts for a connection string, never run it for them)                                                   |
| Release checks  | `pnpm licence:check`, `pnpm release:inventory`                                                                                                                         |
| Design tokens   | `pnpm design:tokens` (regenerate from `DESIGN.md`), `pnpm design:check` (CI), `pnpm design:audit` (CI)                                                                 |
| Demo video      | `pnpm demo:record` (016; set `E2E_PORT` to a free port; mock model, synthetic data)                                                                                    |

## Stack

Next.js 16 (App Router, Server Actions), AI SDK 7, `@ai-sdk/mcp`, Drizzle with Neon Postgres
(PGlite in dev and tests), Better Auth (single owner), Vercel Blob, Vitest and Playwright,
shadcn-style components in `components/ui/`. Models: Ollama Cloud by default, the Vercel AI
Gateway, or any OpenAI-compatible endpoint (Settings lists them). The mock model
(`AI_PROVIDER=mock`, `lib/server/ai/mock-model.ts`) is for tests and is refused on Vercel
production.

## Conventions

- **Server code** lives in `lib/server/`: owner-scoped repos (`ownerId` first), services that
  take `(db, ownerId, input)` and validate with zod, and thin Server Actions in
  `lib/server/actions/` wrapped in `withOwner`. Studio pages stay thin (the owner-only sweep
  in `tests/integration/route-sweep.test.ts` discovers every action and route).
- **Secrets** stay on the server: encrypted with `APP_ENCRYPTION_KEY` (`encryptSecret`), never
  in DTOs, exports, logs (`logError`/`logWarn` redact; `console` is banned by lint) or model
  messages. New `*_ciphertext` columns must be added to `SECRET_COLUMNS` in
  `lib/server/secrets-rotate.ts`.
- **Outbound requests** go through the 009 guards (`guardedFetch`, `guardedToolFetch`).
- **Tests first** (constitution IX). Model behaviour uses the mock model; MCP uses
  `tests/fake-mcp/server.ts`. A closed threat-model row needs a removal check: disable the
  control, see its test fail, restore the file byte for byte (checksum), log it in
  `specs/009-security-hardening/reviews/removal-checks.md`.
- **Design**: tokens live in `DESIGN.md`. Change them there and run `pnpm design:tokens`; never edit
  `app/design-tokens.css` or `lib/design/token-values.ts` by hand. New colours in `app/globals.css` use
  `var(--…)` tokens; a literal needs an entry under DESIGN.md "### Exceptions" (`design:check` enforces it).
- **Accessibility**: e2e specs fail on serious or critical axe violations; keep 4.5:1
  contrast and names that contain visible text.

## Working rules (owner decisions)

- Small PRs, each with CI green. **Never merge a PR**; the owner merges. Changes to approval,
  memory or tool-permission behaviour need the owner's recorded GitHub comment review (Q14).
- No dependency installs without the owner's approval.
- Never print or commit secret values; the owner handles keys.
- Permanent deletions (data, branches, deployments) need explicit approval per item.
- Commit or push only when asked; no attribution lines in commits or PRs.

<!-- SPECKIT START -->

For additional context about technologies to be used, project structure,
shell commands, and other important information, read the current plan
at specs/001-grounded-persona-chat/plan.md
<!-- SPECKIT END -->

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

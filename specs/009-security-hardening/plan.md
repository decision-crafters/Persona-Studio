# Implementation Plan: Security Hardening and Release Readiness

**Branch**: `009-security-hardening` | **Date**: 2026-11-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/009-security-hardening/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command. Its definition describes the execution workflow.

## Summary

Make every known risk to a single-owner Persona Studio deployment either closed by a test that
fails when its control is removed, or accepted by the owner in writing. Then record the
non-author review that lets write tools (R11) start, and produce the release inventory.

The code review of `main` at `ab6127c` ([research.md](./research.md)) found the controls from
001 largely in place. Ten areas still have gaps, each with a decision:

- **Outbound requests:** the connection isn't pinned to the checked address (DNS rebinding), and some address encodings aren't classified (R1).
- **Owner access:** no test sweeps every route and action; sign-in rate limits rely on in-memory defaults; API routes have no origin check (R2).
- **Encryption key:** no key replacement. The owner made it required before release (R3).
- **Logs and errors:** full error objects are logged, and raw messages reach clients (R4).
- **Approvals:** no end-to-end test of a cross-conversation approval, and no gate tied to the review record (R5).
- **Fences:** stripping fence tags can be undone by nesting, and one attribute isn't escaped (R6).
- **Uploads:** the multipart check accepts a file if either the MIME type or the extension is allowed; there's no content check and no per-persona count (R7).
- **Abuse limits:** none on chat, tools or ingestion (R8).
- **Deletion:** uploaded files are never deleted (R9).
- **Release:** no secrets scan, licence check, SECURITY.md or notices file; a deploy URL and real ids appear in tracked docs (R10).

The release decision lives in [threat-model.md](./threat-model.md) (50 rows; D4 accepted, I4 accepted
on condition). The review record format is in [data-model.md](./data-model.md).

## Technical Context

**Language/Version**: TypeScript 5.7 (strict), Node.js 24 (CI and Vercel); undici 6.21 bundled with Node.

**Primary Dependencies**:

- Already in the repo: Next.js 16.4.3, `better-auth` ^1.7.12, `ai` ^7.0.149, `@ai-sdk/mcp` ^2.0.82, `drizzle-orm` ^0.45.4, `@vercel/blob` ^2.8.2, `@vercel/queue`.
- **One addition, approved by the owner 2026-11-07:** `undici` 7.30.1 at an exact version (no `^`) for connection pinning (R1), with a test that ordinary fetch still works. CI and Vercel run Node 24, which bundles undici 7.x, while Node 22 bundles 6.21, so "Node's bundled version" can't match both. `pinnedFetch` therefore uses the package's own `fetch` together with its `Agent`, and never mixes with the global fetch.
- CI only, not npm dependencies: the TruffleHog GitHub Action and `pnpm licenses` (built into pnpm).

**Storage**:

- Neon Postgres or PGlite.
- New tables `rate_limit_counters` and `pending_file_deletions`, plus Better Auth's `rateLimit` table.
- The encryption envelope moves to version 2 with no column change ([data-model.md](./data-model.md)).

**Testing**: Vitest unit and integration (PGlite, mock model, the hand-written fake MCP server, injectable resolvers), plus Playwright e2e.

- New fixtures: planted-instruction documents and a fake MCP server mode that announces a private endpoint.
- A test-only resolver and dispatcher hook proves pinning without real DNS.

**Target Platform**: Vercel (Fluid compute, Node runtime) and self-hosted Node 24.

**Project Type**: a single Next.js web application. This feature adds tests, small server helpers, CI jobs and documents.

**Performance Goals**:

- Security checks add ≤ 5 ms per request; the rate-limit counter is one upsert.
- Pinning adds no extra DNS lookup: it reuses the one already done for the check.

**Constraints**:

- No new end-user features.
- No secrets printed or committed; test keys are generated in tests.
- The existing e2e loopback setup keeps working (R1).
- No hardening code until the owner reviews spec.md (handoff §4); this plan and tasks.md are documents only.

**Scale/Scope**:

- One owner per deployment.
- 50 threat-model rows: 13 already have tests and close with a recorded removal check; the rest need new tests or code.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Principle                                  | Check                                                                                                                                                   | Result |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| I. Independent open-source governance      | Release inventory, licence review and SECURITY.md support an independent public release. No visibility change here (Q10).                               | Pass   |
| II. Solo-user-first, add-ons optional      | Every limit has a default sized for one owner and an env override. Platform firewall and egress proxy are documented as optional.                       | Pass   |
| III. Grounded by default                   | Untouched. Escaping keeps passage text readable to the model, and citations still resolve after source removal (D4).                                    | Pass   |
| IV. The user approves every lasting change | Strengthened: P1–P7 and I2 prove no lasting effect happens without an owner action. Write tools are gated on a recorded non-author review (FR-005/006). | Pass   |
| V. Privacy boundary                        | Strengthened: no secrets in logs or errors (K4, K5), key rotation (K3), release inventory and history scan (L1, L2), synthetic samples (L5).            | Pass   |
| VI. Provider-agnostic models               | No provider-specific code. The obedient mock model is a test double.                                                                                    | Pass   |
| VII. Serverless-friendly, durable state    | Rate limits and pending deletions live in Postgres, not memory. Rotation is per row and resumable.                                                      | Pass   |
| VIII. Accessible by default                | New refusal messages are plain text in existing alert patterns; the Tools tab notice uses the existing banner.                                          | Pass   |
| IX. Tested behavior at trust boundaries    | Core of the feature: every closed row needs a test shown to fail with its control removed (FR-003).                                                     | Pass   |
| Workflow: non-author review                | Owner's recorded PR review counts while the code is agent-written (Q14, clarified 2026-11-07).                                                          | Pass   |

**Post-design re-check (after Phase 1)**: still passes. The `undici` dependency was approved by the owner on
2026-11-07. No Complexity Tracking entries.

## Project Structure

### Documentation (this feature)

```text
specs/009-security-hardening/
├── spec.md
├── plan.md               # this file
├── research.md           # gaps and decisions R1–R12
├── threat-model.md       # the release decision (rows, accepted risks, deferred)
├── data-model.md         # documents, envelope v2, new tables
├── contracts/
│   ├── key-rotation.md   # pnpm secrets:rotate
│   └── security-checks.md # CI jobs, refusals, env defaults
├── quickstart.md         # S-V1–S-V11
├── checklists/requirements.md
├── reviews/              # removal-checks.md, write-tools.md (created during implementation)
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
lib/server/
├── ssrf.ts               # address classes (R1); pinned lookup shared with the MCP guard
├── net/pinned-fetch.ts   # new: fetch bound to the checked address (R1)
├── mcp/client.ts         # guardedToolFetch uses pinnedFetch; loopback flag rules (R1)
├── crypto.ts             # envelope v2, key id, previous key (R3)
├── log.ts                # new: redacting logError (R4)
├── rate-limit.ts         # new: Postgres fixed window (R8)
├── request-origin.ts     # new: Origin / Sec-Fetch-Site check for API routes (R2)
├── ai/instructions.ts    # escape instead of strip (R6)
├── ingestion/            # first-bytes check, source count (R7)
├── blob.ts               # delete + pending deletions (R9)
└── db/schema.ts          # rate_limit_counters, pending_file_deletions
scripts/secrets-rotate.ts # new: pnpm secrets:rotate (R3)
app/api/**                # origin check, rate limits, fixed error messages
next.config.mjs           # security headers (R2)
.github/workflows/        # secrets-scan, licence-check jobs (R10)
SECURITY.md, THIRD_PARTY_NOTICES.md, release/inventory.md
tests/
├── unit/                 # address classes, envelope v2, redaction, escaping, limits
├── integration/          # route/action sweep, pinning, rotation, injection fixtures, uploads, deletion, cross-conversation approval
├── fixtures/injection/   # planted-instruction documents and tool results
└── e2e/                  # refusal messages, write-tool gate
```

**Structure Decision**: the existing single Next.js app. Server hardening lives next to the
code it guards in `lib/server/`. Documents stay under `specs/009-security-hardening/`, except
the root-level `SECURITY.md`, `THIRD_PARTY_NOTICES.md` and `release/inventory.md`.

## Implementation decisions

- **Owner review of the spec (PR #20, 2026-11-07):**
  - `undici` approved, at an exact version, with a fetch regression test.
  - D4 accepted. I4 accepted once P1–P3 and I2 are closed.
  - Private vulnerability reporting is turned on when the repo goes public.
  - Six rows added before work starts: S7 (cookie flags and sign-out revocation), K7 (MCP auth headers in logs), I5 (memory poisoning; the proposal card shows its origin), I6 (safe rendering), P8 (mock model out of production code) and L6 (dependency audit in CI). Tasks T082–T088.

- **Order:** tests come first for every gap (constitution IX). Then come the removal checks for the 13 rows that already have tests, which close quickly. Release work (L1–L5) runs in parallel with code work.
- **R11 gate:** a code constant, `WRITE_TOOLS_REVIEWED`, changed only by a PR that links the `passed` review record. It is never read from the database or from content.
- **Accepted rows I4 and D4** are proposals. They count only after the owner signs them in threat-model.md.
- **Delivery:** small PRs grouped by area (outbound, access, secrets, injection, uploads and limits, deletion, release), each with CI green, stopping for owner review. Areas touching approval and tool permission (P-rows, I-rows) need the owner's recorded review (Q14).

## Complexity Tracking

No constitution violations.

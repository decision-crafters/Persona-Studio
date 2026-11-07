# Contract: security checks, limits and user-facing refusals

## CI jobs (added to `.github/workflows/ci.yml` or a sibling workflow)

| Job           | Runs on                                     | Command                                                    | Fails when                                                                    |
| ------------- | ------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| secrets-scan  | pull requests (diff); manual (full history) | TruffleHog GitHub Action, verified and unverified findings | any finding not listed as a verified false positive in `release/inventory.md` |
| licence-check | pull requests, `main`                       | `pnpm licenses list --prod --json` → allow-list script     | a licence outside the allow-list and not accepted                             |
| test suites   | as today                                    | unit, integration, e2e                                     | any security test fails                                                       |

Allowed licences: MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, CC0-1.0,
BlueOak-1.0.0, Unlicense.

## Refusals (HTTP and UI)

| Case                     | Status | `error.code`       | Message shown to the user                                            |
| ------------------------ | ------ | ------------------ | -------------------------------------------------------------------- |
| No owner session         | 401    | `unauthorized`     | "Sign in to continue."                                               |
| Cross-site request       | 403    | `forbidden_origin` | "This request came from another site and was blocked."               |
| Rate limit reached       | 429    | `rate_limited`     | "You've hit the limit for {action}. Try again in {minutes} min."     |
| Upload type or content   | 415    | `unsupported_type` | "Only PDF, plain text and Markdown files can be added."              |
| Upload too large         | 413    | `limit_exceeded`   | "This file is larger than {n} MB."                                   |
| Too many sources         | 409    | `limit_exceeded`   | "This persona already has {n} sources. Remove one to add another."   |
| Outbound address refused | 400    | `url_refused`      | "That address points inside a private network, so it can't be used." |
| Internal error           | 500    | `internal`         | "Something went wrong on the server. Try again."                     |

Upload type rule (as built): the extension must be `.pdf`, `.txt`, `.md` or `.markdown`, and the
declared type must be an allowed type or unknown (empty or `application/octet-stream`). The
bytes are checked in ingestion before anything is indexed: a PDF must start with `%PDF-`, and
text must be valid UTF-8 with no NUL bytes. Server actions use the same `rate_limited` code,
added to the shared `ErrorCode` type and mapped to 429.

`Retry-After` is set on 429. No response body includes stack traces, query parameters, storage
paths or provider messages.

## Configuration (env, all optional with defaults)

| Variable                              | Default | Meaning                       |
| ------------------------------------- | ------- | ----------------------------- |
| `RATE_LIMIT_CHAT_PER_10_MIN`          | 60      | Model replies per owner       |
| `RATE_LIMIT_TOOL_EXECUTIONS_PER_HOUR` | 120     | Tool executions per owner     |
| `RATE_LIMIT_INGEST_PER_HOUR`          | 50      | Source ingestions per owner   |
| `KNOWLEDGE_MAX_SOURCES_PER_PERSONA`   | 200     | Sources per persona           |
| `APP_ENCRYPTION_KEY_PREVIOUS`         | unset   | Old key, only during rotation |

`ALLOW_LOOPBACK_TOOL_SOURCES=1` stays test-only. It is never honored when
`VERCEL_ENV=production`, and while it's on the server logs a startup warning and the Tools tab
shows a notice.

## Memory proposal origin (FR-019a, as built)

`MemoryProposalPartData` gains three optional fields, additive as C-12(b) allows:
`originKind` (`message` · `passage` · `tool` · `model`), `originLabel` (the passage source
title or tool result label) and `originExcerpt` (at most 160 characters). The proposal card
shows "From your message: …" for the user's own message. For a passage or tool result it
shows a "Not from you … Check it before accepting." note. A passage or tool match between 30% and 60% (after light stemming) sets `originMatch: "partial"`, and the card says "May not be from you … may have come from …" (owner review of #27). Older proposals without these
fields keep the previous wording.

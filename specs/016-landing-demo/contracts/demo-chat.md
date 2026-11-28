# Contract: POST /api/demo/chat

This is a public route: no session, no owner. Same-origin only; cross-site requests are refused with the existing `crossSiteRefusal`.

## Request

```jsonc
{
  "messages": [                       // 1–12 items, the newest last; the last must be "user"
    { "role": "user" | "assistant", "text": "…" }   // text 1–8,000 chars (FR-014)
  ],
  "approval": {                       // optional: the answer to a pending approval card
    "token": "…",                     // ≤ 2,000 chars, from the approval request
    "approved": true | false
  }
}
```

- The whole body is at most 64 KB. Unknown fields are rejected (zod `strict`).
- Assistant messages from the client are only used as context for the scripted model. Their citations aren't trusted or re-sent.

## Order of checks

1. **Same origin.** If not: `403 forbidden_origin`, from the existing `crossSiteRefusal`.
2. **The switch.** When off: `404 demo_off` ("The demo isn't available right now.").
3. **The body.** Shape and size: `400 invalid_input` or `413 too_long`.
4. **The visitor key** (R6).
5. **The message limits** (skipped for a request that only answers an approval card: an approval answer is not a new message; analyze A1):
   - the total `demo_message` limit: `429 demo_busy` ("The demo is busy. Try again later."), with `Retry-After`;
   - then the visitor's limit: `429 demo_limit` ("You've reached the demo's limit. Try again in N min."), with `Retry-After`.
6. **If `approval` is present:** verify the token (signature, expiry, visitor, matching arguments). If it fails: `400 approval_invalid`, and nothing runs. If approved, charge the lookup limits (`429 demo_busy` or `demo_limit`, as above), then call `learn_search`.
7. **Stream the reply** as a UI message stream, with the same part types as the studio: `text`, `data-citation` and the tool approval or result parts.

## Response stream

| Situation               | Parts                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| Covered question        | text with `[1]`… and one `data-citation` per marker (`kind: "passage"`)                                         |
| Not covered             | text saying the sources don't cover it; no citations (FR-007)                                                   |
| Tool question           | text, then `tool-learn_search` with `state: "approval-requested"`, `input: { query }` and `approval: { token }` |
| After approval          | `tool-learn_search` `output-available`, then text citing `[T1]` with a `data-citation` (`kind: "tool_result"`)  |
| After decline           | `output-denied`, then text saying the persona didn't look it up                                                 |
| Tool failure or timeout | `output-error` with a short reason, then text saying it couldn't check (spec edge case)                         |

## Guarantees

- **No reads or writes of owner data** (FR-010). The only database touch is `demo_rate_counters`, plus one read of `workspace_settings.features.demo`.
- **No logging** of message text, the IP or the visitor key. Errors go through `logError` with redaction.
- **No retries** of the tool call. One approved token means at most one call per request.
- **The tool:** only `microsoft_docs_search` on `learn.microsoft.com`, with `query` of at most 200 characters (R5).

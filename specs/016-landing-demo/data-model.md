# Data Model: Landing demo

The sandbox stores almost nothing. There is one new table, one new settings key, and content that ships with the app.

## demo_rate_counters (new table, migration `0023_demo_sandbox`)

| Column         | Type        | Rules                                                                                                                        |
| -------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `key`          | text        | A 64-character hex visitor key (R6), `untrusted`, or `all` for the totals. CHECK: `key ~ '^([0-9a-f]{64}\|untrusted\|all)$'` |
| `action`       | text        | CHECK: `action IN ('demo_message', 'demo_lookup')`                                                                           |
| `window_start` | timestamptz | The start of the fixed window: an hour for visitor keys, a UTC day for `all`                                                 |
| `count`        | integer     | CHECK: `count >= 0`; default 0                                                                                               |

- **Primary key:** `(key, action, window_start)`.
- **No `owner_id`:** the counters belong to the deployment, not to an owner's data. They are left out of exports and of the owner-scoped sweep, with a documented reason.
- **Writes:** one conditional upsert per check, `count = count + 1 WHERE count < limit` (R7). On each write, rows of that action whose window started more than two windows ago are deleted, for any key, so a visitor who never returns doesn't leave a row behind (analyze U1).
- **Retention:** at most two days for `all`, and at most two hours for visitor keys. Visitor keys can't be linked across days because the salt changes daily.

## workspace_settings.features.demo (new key)

| Field           | Type    | Default               | Changed by                                |
| --------------- | ------- | --------------------- | ----------------------------------------- |
| `features.demo` | boolean | `false` (when absent) | `setDemoEnabled({ enabled })`, owner only |

- **Type:** `features` becomes `{ rooms: boolean; evolution: boolean; demo?: boolean }`. A missing key means off.
- **Reads:** `isDemoEnabled(db)` resolves `getDeploymentOwnerId()` and reads only this key. It returns `false` when no owner exists.

## Demo content (shipped, not stored)

| Item           | Where                              | Shape                                                                                               |
| -------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| Demo persona   | `lib/server/demo/persona.ts`       | `{ name: "Lanternfly Guide", role, instructions, suggestedQuestions: string[3..4], avatar }`        |
| Demo documents | `lib/server/demo/content/*.md`     | 3–5 synthetic Markdown files, each with a title                                                     |
| Passages       | built at module load (`search.ts`) | `{ id, sourceTitle, location (heading path), text (≤ 1,200 chars), contextBefore?, contextAfter? }` |

**Citations in a reply** use the studio's `CitationPartData` shape:

- **From a passage:** `kind: "passage"`, `sourceKind: "markdown"`, `status: "current"`. The passage text is in the part, so `/try` opens it without a server lookup.
- **From a tool result:** `kind: "tool_result"`, `n: "T1"`, with the Learn page title and URL as the source.

## Request-only values (never stored)

| Value          | Lifetime                          | Notes                                                                        |
| -------------- | --------------------------------- | ---------------------------------------------------------------------------- |
| Conversation   | the page in the visitor's browser | Up to 12 text messages of at most 8,000 characters each are sent per request |
| Approval token | 10 minutes                        | HMAC over `{ tool, argsHash, visitorKey, exp }` (R4)                         |
| Visitor key    | one request (derived)             | From the IP and the daily salt; only written as a counter key                |

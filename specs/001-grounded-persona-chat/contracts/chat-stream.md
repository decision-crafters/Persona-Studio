# `POST /api/chat`: Chat Stream Contract

Server: `app/api/chat/route.ts` (Node runtime, `maxDuration = 60`). Client: `useChat` from `@ai-sdk/react`, with a `DefaultChatTransport` whose `prepareSendMessagesRequest` sends **only the newest message** (or the newest approval responses) plus ids. The server is the source of truth for history.

## Request

```ts
type ChatRequest = {
  conversationId: string; // must belong to the owner and be kind 'direct'
  personaId: string; // must equal conversation.persona_id
  message?: PersonaUIMessage; // the new user message (role 'user', text parts only)
  approvals?: Array<{
    // present when resuming after approval responses
    approvalId: string;
    approved: boolean;
    reason?: string; // optional decline reason
  }>;
};
```

Validation:

- Exactly one of `message` or `approvals` must be present.
- User text is limited to 8,000 characters.
- `approvals[*].approvalId` must map to a `tool_calls` row with `status='pending'` in this conversation. The row's `args_hash` must equal the hash of the tool-call input stored in history. A stale or unknown id returns `409 conflict`.

## Server pipeline (normative order)

1. `requireOwner()`. Load the conversation and persona (owner-scoped). If none, return `404`.
2. Load history from `messages` and run `validateUIMessages({ messages, tools, dataSchemas, metadataSchema })`. Append the new user message, or apply the approval decisions (update the `tool_calls` rows and set the matching tool parts to `approval-responded`).
3. If no chat provider key is configured, return `424 { error:{ code:'provider_not_configured' } }`. The UI shows the "Add a model key" banner (FR-031).
4. **Retrieve**: hybrid FTS and vector search over this persona's ready chunks, keeping the top 8 above the relevance floor (research R6). This is skipped on approval-resume turns, which reuse the previous turn's retrieval set.
5. **Build instructions**, each part as its own delimited section:
   - the persona's soul (identity, backstory, values, voice guide, tone)
   - the **boundaries** (non-overridable)
   - accepted private memories only
   - numbered passages `[1..k]`, marked as untrusted reference data
   - citation and uncertainty rules
   - the tool-use policy
6. **Tools**:
   - MCP tools from this persona's enabled sources whose permission is not `off` and that have not drifted. They are namespaced `"{sourceSlug}__{toolName}"`.
   - The internal `propose_memory` tool.
   - `toolApproval` = the policy in research R8. **R3 (2026-11-03):** every exposed tool returns `user-approval`; only `read` tools with permission `approval` are exposed.
   - `stopWhen: isStepCount(5)`.
7. `createUIMessageStream({ execute({ writer }) { … } })`:
   - `writer.write({ type:'start', messageId })`
   - for each retrieved source: `writer.write({ type:'source-document', sourceId, mediaType, title })`
   - `writer.write({ type:'data-retrieval', data:{ searched:k, sources:n, mode:'hybrid'|'lexical' } })`
   - `const result = streamText({ model, instructions, messages: await convertToModelMessages(history), tools, toolApproval, stopWhen, onEnd })`
   - `writer.merge(toUIMessageStream({ stream: result.stream, sendStart:false, originalMessages: history, generateMessageId, onEnd: persist }))`
8. `streamText.onEnd`:
   - parse the `[n]` and `[Tn]` markers
   - insert the `citations` snapshots
   - `writer.write({ type:'data-citation', id:\`cit-${n}\`, data: CitationPartData })` for each valid citation
   - `writer.write({ type:'message-metadata', messageMetadata:{ grounded, invalidMarkers, model, usage, status } })`
   - close the MCP clients
9. `toUIMessageStream.onEnd` (`persist`): upsert the response message into `messages`, and upsert the `tool_calls` rows from tool parts (`approval-requested` creates a `pending` row with `approval_id` and `args_hash`).
10. Return `createUIMessageStreamResponse({ stream })`.

Abort handling: when the client calls `stop()` or disconnects, the response message is persisted with `metadata.status='stopped'`. Partial text is kept and is never duplicated (spec edge case).

## Stream parts the client must handle

| Part `type`                    | Persisted                   | Meaning / rendering                                                                                                                                                                                                                                                                                                                  |
| ------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `text`                         | yes                         | Assistant prose. `[n]` / `[Tn]` markers become `CitationChip`s bound to `data-citation` parts. Unresolved markers render as plain text.                                                                                                                                                                                              |
| `source-document`              | yes                         | One per retrieved source. Rendered as "Searched N sources", collapsed.                                                                                                                                                                                                                                                               |
| `data-retrieval`               | yes                         | `{ searched, sources, mode }`                                                                                                                                                                                                                                                                                                        |
| `data-citation`                | yes                         | `CitationPartData` (see `ui-message-types.ts`). Opens the source panel.                                                                                                                                                                                                                                                              |
| `data-memory-proposal`         | yes                         | `{ memoryId, text, status }`. `MemoryProposalCard` with Accept, Edit and Reject calls `decideMemoryProposal`.                                                                                                                                                                                                                        |
| `tool-{name}` / `dynamic-tool` | yes                         | States: `input-streaming`, `input-available`, `approval-requested`, `approval-responded`, `output-available`, `output-error`, `output-denied`. `approval-requested` with `approval.isAutomatic !== true` renders `ApprovalCard` using `approval.descriptor` (`personaName`, `toolSourceName`, `kind`) and `input` as the args table. |
| `reasoning`                    | no (dropped before persist) | Not shown in phase 1.                                                                                                                                                                                                                                                                                                                |
| message metadata               | yes                         | `{ grounded, invalidMarkers, model, status }`. When `grounded === false`, show the "Not grounded in this persona's knowledge" badge (FR-012).                                                                                                                                                                                        |

## Approval round-trip (FR-022, FR-023)

```
assistant step → tool part state 'approval-requested' (+ tool_calls row 'pending', approval_id, args_hash)
user clicks Approve/Decline → addToolApprovalResponse({ id: approvalId, approved })
useChat sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses
  → POST /api/chat { conversationId, personaId, approvals:[…] }
server: verify each pending row (owner, conversation, args_hash) → record decided_at → continue streamText
  approved: execute wrapper claims row (approved→running) → run MCP tool once → completed|failed
  declined: tool part → 'output-denied'; persona acknowledges; no side effect
```

Several approvals in one step are independent. Each one has its own `approvalId` and its own row.

**R3 details (2026-11-03):**

- An `approvals` request must answer every `approval-requested` part of the last assistant message (`400 invalid_input` otherwise). Each answer is still checked and recorded on its own row; the client sends them together once all cards are decided (`lastAssistantMessageIsCompleteWithApprovalResponses`).
- The server attaches `approvalDescriptor = { personaId, personaName, toolName, toolSourceName, kind }` to each `tool-approval-request` chunk, and adds `decidedAt` and `decidedBy: 'you'` when it records the decision. The descriptor is display data only; the decision is checked against the `tool_calls` row.
- The pending `tool_calls` row is written before the approval chunk reaches the client.
- A failing tool call ends as `output-error` with a credential-free `errorText`; the reply continues and is not marked `failed`.
- A tool source that can't be reached adds a `data-tool-source-error` part `{ sourceName, message }`, and the reply uses knowledge only.

## Error responses (before streaming)

`401 unauthorized` · `404 not_found` · `400 invalid_input` · `409 conflict` (stale approval) · `424 provider_not_configured`. Errors after streaming has started are sent as a stream `error` part. The message is then persisted with `metadata.status='failed'`, and the UI offers Retry.

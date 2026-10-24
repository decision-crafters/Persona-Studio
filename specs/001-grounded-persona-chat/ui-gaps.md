# UI Gaps for Phase 1: Grounded Persona Chat (helper doc, not a Spec Kit artifact)

**Feature**: [spec.md](./spec.md) | **Code reviewed**: `tosin2013/Persona-Studio` @ `77c824c` (main, 2026-10-08)

Each gap below lists what the code does now (with file paths), the spec requirement it blocks,
and a v0 prompt chunk you can paste as is. Gaps are ordered by priority. G1–G3 are structural
and should be done before any backend wiring.

Global instruction to put before any chunk:

> Keep the existing visual design, CSS classes in `app/globals.css`, and the `components/ui/*` primitives. Do not add a backend, fetch calls, or new dependencies. Keep everything typed (no `any`). Data comes in through props from a single mock module so it can later be swapped for server data. Keep `aria-*` labels and keyboard behavior.

---

> **Status (2026-10-18):** G1–G3 landed in PR #1 (`7521210`) and the contract alignment in PR #2 (`ff00e75`). G4 (inline citation chips and source panel) and G5 (per-tool-call approval cards wired to mock state) landed in round 2. G6 onward are still open.

## G1. Replace the single-page `view` state with App Router routes (FR-017, US2) — ✅ Done

**Now**: `app/page.tsx` renders only `<PersonaStudio/>`. `components/persona-studio.tsx` switches screens with `useState("library")` (`view` = library | rooms | chat | room | editor | evolution) and opens settings, help, and workspace through a single `modal` string. The URL never changes, so nothing can be deep-linked, reloaded, or reached with back and forward.

**v0 prompt**:

> Refactor the app to use Next.js App Router routes instead of the `view` state in `components/persona-studio.tsx`. Create `app/(studio)/layout.tsx` that renders the sidebar and top bar (extract them into `components/studio-sidebar.tsx` and `components/studio-topbar.tsx`), with the active nav item and breadcrumb taken from the current pathname. Add these routes: `/` (persona library), `/personas/new` (editor, create mode), `/personas/[personaId]` (redirects to the latest conversation or an empty chat), `/personas/[personaId]/chat/[conversationId]`, `/personas/[personaId]/edit?tab=soul|knowledge|memory|tools|boundaries` (tab kept in the query string), `/settings`. Leave placeholder pages for `/rooms`, `/rooms/[roomId]`, and `/evolution` showing "Coming in a later phase", built with the existing empty-state styles. Replace all `navigate()` and `openChat()` calls with `<Link>` or `router.push`. Keep the mobile sidebar open and close behavior. Make the Settings and Help dialogs open as routes or with `?dialog=` so they can be linked.

## G2. Stable string IDs and a typed mock data module (FR-003, Key Entities) — ✅ Done

**Now**: `lib/personas.tsx` uses numeric `id: 0..5`. `lib/persona-context.ts` takes the voice, knowledge, memory, tools, quote, and reply from `profiles[persona.id % profiles.length]`, so a new persona (created as `{...initialPersonas[0], id: personas.length}` in `persona-studio.tsx`) silently inherits Sage's profile. `Portrait` labels itself as `initialPersonas[id % 6].name` and picks its accent the same way. Rooms have no id (`key={i}`). Tools appear in two incompatible forms: `persona.tools: ["notion","search","drive","code"]` for card icons, and profile strings like `"Notion · Create page"` for permissions. `sources: number` is stored separately from the `knowledge: string[]` titles.

**v0 prompt**:

> Create `lib/types.ts` with these types and migrate all components to them: `Persona { id: string; slug: string; name: string; identity: string; backstory: string; values: string[]; voiceGuide: string; warmth: number; directness: number; avatar: { kind: 'preset'; index: number } | { kind: 'image'; url: string }; accent: string; boundaries: string[]; modelId?: string; updatedAt: string; version: number }`, `KnowledgeSource { id; personaId; title; type: 'pdf'|'text'|'markdown'|'url'; status: 'queued'|'processing'|'ready'|'failed'; error?: string; passageCount: number; addedAt }`, `ToolSource { id; personaId; name; url; status: 'connected'|'error'|'checking'; tools: Tool[] }`, `Tool { id; name; description; kind: 'read'|'write'|'unknown'; permission: 'auto'|'approval'|'off' }`, `MemoryItem { id; personaId; text; status: 'proposed'|'accepted'|'rejected'; originMessageId?: string; createdAt }`, `Conversation { id; personaId; title; updatedAt }`, `Message`, and `Citation` (see G4). Move all mock data into `lib/mock-data.ts`, keyed by persona id, with no modulo lookups. Delete `personaContext()`'s `profiles[id % 6]` fallback, and make `Portrait` take `persona` (name, avatar, accent) instead of a numeric id. A new persona gets an empty knowledge, tools, and memory set, and the next free preset avatar and accent. Card tool icons are derived from the persona's ToolSources.

## G3. Split `ChatView` into presentational components driven by props (FR-016, FR-018) — ✅ Done

**Now**: `components/studio-chat.tsx` (84 dense lines) mixes everything: seeded canned transcript (`'How should we approach our next product chapter?'` plus `personaContext(p).reply`), fake streaming with `setInterval` slicing a string, room modes, autonomous timer, one global `approval` state, and the context panel. Timestamps are hardcoded (`i<3?'10:42 AM':'Just now'`). The user avatar is hardcoded as "JD".

**v0 prompt**:

> Split `components/studio-chat.tsx` into: `ChatHeader` (persona avatar, name, identity, Edit persona link, context-panel toggle), `ConversationList` (left column or dropdown for the persona's conversations, plus a "New conversation" action), `Transcript` (renders `messages: Message[]`), `MessageItem` (one message: author, real time from `createdAt`, rendered parts), `Composer` (`onSend(text)`, `onStop()`, `status: 'idle'|'streaming'|'error'`; show a Stop button while streaming), and `ChatPage` (layout only). Model a message as `Message { id; role: 'user'|'assistant'; createdAt; status: 'complete'|'streaming'|'stopped'|'failed'; grounded: boolean; parts: Array<{type:'text'; text: string} | {type:'citation'; citationId: string; n: number} | {type:'tool-call'; toolCallId: string} > }`. Remove the canned seed transcript and the `setInterval` streaming. Instead, a mock `useMockChat(conversationId)` hook in `lib/mock-chat.ts` streams a mock reply for demo purposes behind the same interface. Move group or room logic (mode select, autonomous bar, mention picker, round-robin) into `components/room-chat.tsx`, unchanged, so the 1:1 chat stays simple. Add an empty-conversation state with three suggested questions derived from the persona's knowledge titles, and an inline error state with Retry.

## G4. Real inline citations and a passage-accurate source panel (FR-010–FR-014, US1) — ✅ Done

**Now**: In `studio-chat.tsx` every persona turn gets `source: personaSources(p)[0]`, and the UI always shows a single `[1]` button appended at the end of the paragraph. `lib/persona-context.ts#personaSources` synthesizes four paragraphs per source from template strings, and the highlight is the paragraph that equals `profile.quote`. `components/persona-context-panel.tsx` highlights it with `<mark>` and focuses it, which is a good base. There is no passage location, no handling for multiple citations, no "source removed or changed" state, and no "ungrounded" indicator.

**v0 prompt**:

> Render citations inline where they occur in the message text as numbered chips `[1] [2] …`, using the `citation` parts from G3. Each chip has `aria-label="Citation n: <source title>, <location>"`. Add a compact "Sources" row under each assistant message listing its distinct sources. `Citation { id; n; sourceId?; sourceTitle; sourceType; location: string /* e.g. 'p. 4 · §2.1' */; passage: string; context?: { before: string; after: string }; status: 'current'|'changed'|'removed'; toolCallId?: string }`. In `PersonaContextPanel`, the source view shows the title, a type badge, the location, `context.before`, the highlighted `passage` (keep the existing `mark` styles and focus behavior), and `context.after`, plus Previous and Next citation buttons and a "View whole document" action. If `status` is 'changed' or 'removed', show a warning banner: "This source changed after the answer was given. Showing the passage captured at that time." For tool citations, show the tool name and a pretty-printed raw result in a scrollable code block. When `message.grounded === false`, show a subtle "Not grounded in this persona's knowledge" badge on the message. Closing the panel returns focus to the chip that opened it.

## G5. Approval cards per tool call, with exact arguments (FR-021–FR-023, US3) — ✅ Done

**Now**: `studio-chat.tsx` picks a single `requester` and `requestedTool` (the first permission whose name includes "Create" and that isn't Disabled). It keeps one `approval` string for the whole chat and always shows the same hardcoded action `“Next chapter: discovery plan”`, labeled "Simulated tool". The card does name the persona (`{requester.name} requests your approval`), which addresses an earlier design review finding.

**v0 prompt**:

> Replace the single approval state with per-tool-call cards. `ToolCall { id; personaId; toolName; sourceName; kind: 'read'|'write'; args: Record<string, unknown>; status: 'pending'|'approved'|'declined'|'running'|'completed'|'failed'; result?: unknown; decidedAt?: string }`. Read calls render as a collapsed "Used <tool> · <source>" row that can be expanded to show args and result. Write calls render an approval card with the persona's avatar, name, and accent, the text "<Persona> wants to <tool> in <source>", an args table (key, value; long values collapsible), and Approve, Decline, and "View details" buttons. After a decision, the card collapses to a one-line status ("Approved by you · 10:42" or "Declined · no changes made"). Multiple pending cards in one message are independent. Use `role="alertdialog"` semantics only on focus, and announce new pending approvals via a polite live region. Disable the composer's send button while a reply is waiting on approval, with the hint "Waiting for your approval".

## G6. Knowledge tab shows real ingestion states (FR-007, FR-008)

**Now**: `components/studio-editor.tsx` Knowledge tab appends file names to a `string[]`. Rows show `i < 3 ? "48 chunks · Synced 2 hours ago" : "0 chunks · Demo source added"` with a check icon. Notion, Google Drive, URL, and MCP buttons all add a text string labeled "demo source". The upload area accepts any file type (`<input type="file" multiple>` with no `accept`).

**v0 prompt**:

> In the editor Knowledge tab, render `KnowledgeSource[]` rows with a type icon, title, status pill (Queued, Processing with a progress indicator, Ready · N passages, Failed · reason), and added date, plus a row menu with Retry (failed only), Replace, and Remove (with confirmation). Restrict the upload input to `.pdf,.txt,.md` and show a per-file size limit hint. Rejected files show an inline error. Keep the "Add from URL" input. Remove the "Notion" and "Google Drive" knowledge buttons. Per the 2026-10-10 clarification, workspaces are reachable only as live tools in phase 1, so replace them with a hint, "Connect Notion or Drive as a tool →", that links to the Tools tab. Move "MCP server" to the Tools tab. Add an empty state: "No knowledge yet. This persona will answer from general knowledge and mark replies as ungrounded."

## G7. Tools tab connects tool servers and sets per-tool permissions (FR-019–FR-021, FR-025)

**Now**: The Tools tab in `studio-editor.tsx` lists `Object.keys(draft.permissions)`, which are the profile strings from `lib/persona-context.ts`, each with the text "MCP server · Connected in demo". It has a `<select>` with options Read-only auto, Write needs approval, and Disabled. A write tool can be set to "Read-only auto", and there is no way to add a server.

**v0 prompt**:

> Rebuild the editor Tools tab around `ToolSource[]`. Add an "Add tool server" form with fields Name, Server URL, Transport (HTTP or SSE), and Authorization header. The header field is a password input that, once saved, shows only "•••• saved" with Replace and Remove. Add a "Test connection" button with states Checking, Connected · N tools, and Error · message. Under each source, list its tools with name, description, and a Read, Write, or Unknown badge, plus a segmented control: Automatic, Needs approval, Off. Automatic is disabled for Write and Unknown tools, with the tooltip "Write tools always need your approval". Show a source-level error banner with Retry when status is 'error'. Remove the `MCP server` button from the Knowledge tab.

## G8. Memory tab lists items and handles proposals (FR-026–FR-028, US4; every proposal individually approved per the 2026-10-10 clarification)

**Now**: The editor Memory tab in `studio-editor.tsx` has two free-text `Textarea`s (`privateMemory`, `sharedMemory`), and the chat context panel shows the same single strings. There are no items, no provenance, and no proposals. Shared memory belongs to phase 2.

**v0 prompt**:

> Replace the Memory textareas with a list of `MemoryItem`s. Each row has the text (editable inline), its origin ("From conversation <title> · <date>", linked to that message), and Edit and Delete actions. Add a "Proposed" section at the top showing pending items with Accept, Edit & accept, and Reject. Each proposal is decided on its own; do not add an "Accept all" action. Also render a proposed memory inline in the chat transcript as a small card under the assistant message: "<Persona> would like to remember: …" with Accept, Edit, and Reject. Label the section "Private to <Persona>. Never shared with other personas." Hide shared memory in phase 1, or show it as "Shared room memory arrives with group rooms".

## G9. Quick create for solo users, plus full import and export of persona.json (FR-001, FR-006, US5, SC-001)

**Now**: "New persona" in `persona-studio.tsx` (in three places, duplicated) spreads `initialPersonas[0]` (Sage), so a new persona inherits Sage's color and profile. The editor opens on five tabs. Import in `studio-editor.tsx` reads only `name`, `summary`, and `role` from the JSON. There is no export.

**v0 prompt**:

> Add a "Quick create" dialog opened by every "New persona" button (extract one `openNewPersona()` helper). It has fields Name (required), One-line identity (optional), and "Voice in a sentence" (optional), plus an optional drop zone for one knowledge file. It offers "Create & chat" and "Create & customize" (which opens the full editor). It assigns the next unused preset avatar and accent. Add "Create another" so three characters can be made back to back. In the editor header, add an "Export persona.json" action next to Import. On import, map identity, backstory, values, voice guide, tone, and boundaries. Then show a review summary with "Imported: …" and "Not supported yet: …" lists before saving. Export excludes memory and credentials by default, with a checkbox "Include private memory".

## G10. Settings: model provider and an honest app shell (FR-030, FR-031, FR-029)

**Now**: Settings is a dialog in `persona-studio.tsx` saying "No external services are connected". The sidebar and top bar hardcode "Jamie Davis" and "JD", "All systems in sync", the Soul evolution count `3`, the "With updates" count `2`, and "Interactive preview · Mock data" or "Simulated chat" footnotes. The persona-card "Evolved …" text and evolution badges show phase-4 concepts.

**v0 prompt**:

> Create a `/settings` page with sections. Model provider shows provider name (default "Ollama Cloud"), key status (Configured or Missing, never the key itself), a default chat model dropdown, and a "Test model" button. Account shows a name and avatar initials from props. Add a first-run banner shown when the provider is missing: "Add a model key to start chatting" with a link to Settings. Replace every hardcoded user name, initials, count, and the "All systems in sync" text with props (`user`, `providerStatus`, `counts`). Hide the Rooms and Soul evolution nav items and the card "Evolved …" and evolution badges behind a `features: { rooms: boolean; evolution: boolean }` prop, defaulting to false in phase 1. Remove the "Mock data" and "Simulated chat" footnotes when not in demo mode (`demo: boolean` prop).

## G11. Accessibility and layout fixes found in code (FR-032, SC-010)

**Now**: `Portrait` in `lib/personas.tsx` sets `aria-label` from `initialPersonas[id % 6]`, which gives the wrong name for custom personas. The tone sliders in the editor are raw `<input type="range">` without `aria-valuetext`, while `components/ui/slider.tsx` exists but is unused (as are `switch`, `tooltip`, `separator`, and `label`). The citation chip text is only `[1]`. The sidebar overflow is now handled (`app/globals.css` sets `.sidebar` to `overflow:hidden`, scrolls `.sidebar-personas`, and hides `.studio-note` at `max-height:760px`), which should resolve the earlier 1280×800 finding but should be verified.

**v0 prompt**:

> Fix accessibility: `Portrait` takes the persona's name for its `aria-label` from props. Replace raw range inputs with `components/ui/slider.tsx`, using `aria-valuetext` such as "Warmth 75 of 100, warm". Make sure every icon-only button has a label and a `Tooltip` from `components/ui/tooltip.tsx`. Move focus to the new screen's `<h1>` after route changes. Streaming replies go into an `aria-live="polite"` region that announces only on completion. Make persona accents meet 3:1 contrast against `--background` for borders and 4.5:1 for accent-colored text, or pair accent text with a neutral label. Verify at 1280×800 and 360×740 that Settings and Account stay visible in the sidebar.

---

### Out of scope for phase 1 (keep the code, hide it behind feature flags)

- Group rooms, the room creation dialog, round-robin, autonomous runs (`studio-chat.tsx` group branches, `persona-studio.tsx` room modal): phases 2–3. The autonomous bar already pauses for approval and while the user types, and it shows an "Up next" next-speaker indicator. Keep these for phase 3.
- Soul evolution (`EvolutionReview` in `studio-editor.tsx`): phase 4. Proposals are hardcoded to ids `[0, 1]`, and the second is always Nova (`initialPersonas[2]`). The first uses whichever persona is selected, so if Nova is selected both cards are Nova. Rollback only changes a `version` label, and the history list `v1.4 … v1.1` is hardcoded and shows "v1.4 · Today" even before approval.

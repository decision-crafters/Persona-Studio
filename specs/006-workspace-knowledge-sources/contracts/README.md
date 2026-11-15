# Contracts: Workspace Knowledge Sources, Google Drive first (006)

Interfaces 006 adds. 001's cross-cutting rules apply unchanged (`specs/001-grounded-persona-chat/contracts/README.md`):

- an owner session on everything;
- ids resolved with `ownerId` (`404` for anything else);
- zod validation and `ActionResult<T>`, with 001's error codes;
- no secret ever returned.

| File                                     | Covers                                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| [server-actions.md](./server-actions.md) | Browse Drive, add files and folders, pending additions, checks, removed rows, Save to Drive |
| [drive-tools.md](./drive-tools.md)       | Exactly which Drive MCP tools 006 calls, with which arguments, and how results map          |
| [check-engine.md](./check-engine.md)     | The change check: claims, leases, budgets, outcomes, and the tick step                      |
| [drive-types.ts](./drive-types.ts)       | Type-only contract for the DTOs the UI consumes                                             |

No new route handlers: the daily check runs inside 012's existing tick (`/api/schedules/tick`), so the route sweep's allow-list is unchanged.

UI changes (no new pages):

- the persona's Knowledge tab: "Add from Google Drive", pending additions, removed Drive rows, "Check now" and the auto-check switch;
- the source panel: "Open in Google Drive" on Drive citations;
- "Save to Drive" on a persona reply and on a research brief (007), and a "New Drive document" entry in the Knowledge tab;
- a `propose_drive_document` proposal card in chat.

# HTTP Routes: Persona Generator (014)

v1 adds no new public HTTP routes. Starting a workshop, reading a proposal, and deciding a card are server actions (`contracts/server-actions.md`). Knowledge files approved onto the new persona are read through the existing knowledge routes.

If implementation needs a preview route for a large draft blob, it must be owner-scoped, require a signed-in owner, and must not create a persona:

| Method | Path                                        | Notes                                                                             |
| ------ | ------------------------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/api/persona-proposals/[proposalId]/draft` | Optional. Owner only. Returns the draft JSON for the card. 404 for another owner. |

Workshop and library pages stay inside `app/(studio)/` and follow the usual 404-when-signed-out behaviour. The workshop start is hidden when Rooms is off (FR-003).

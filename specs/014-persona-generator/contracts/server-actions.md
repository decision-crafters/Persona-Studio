# Server Actions (`'use server'`): Persona Generator (014)

All live in `lib/server/actions/workshop.ts`, wrapped in `withOwner()`, and delegate to owner-scoped services in `lib/server/workshop/` taking `(db, ownerId, input)`. Errors use `ActionResult<T>` (`unauthorized`, `invalid_input`, `not_found`, `conflict`, `limit_exceeded`, `rate_limited`, `unavailable`).

While `PERSONA_PROPOSALS_REVIEWED` is off, `decidePersonaProposal` returns `unauthorized` (or a dedicated not-reviewed error used by the other gates) and does not change any row.

## Start and seed (US1)

| Action                 | Input                                    | Output                                                      | Notes                                                                                                    |
| ---------------------- | ---------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ensureWorkshopSeeds`  | none                                     | `{ personas: SeedPersonaDTO[]; created: WorkshopRole[] }`   | Idempotent. Creates missing roles only; never overwrites an owner persona                                |
| `resetWorkshopSeeds`   | `{ confirm: true }`                      | `{ personas: SeedPersonaDTO[] }`                            | Restores shipped souls and default membership for the four roles                                         |
| `startPersonaWorkshop` | `{ prompt: string; maxRounds?: number }` | `{ roomId: string; runId: string; conversationId: string }` | Requires Rooms on. Seeds if needed, opens a fresh conversation, starts a 003 run. Rate: `workshop_start` |
| `listPersonaProposals` | `{ status?: PersonaProposalStatus }`     | `{ proposals: PersonaProposalDTO[] }`                       | Owner-scoped, newest first                                                                               |
| `getPersonaProposal`   | `{ proposalId: string }`                 | `{ proposal: PersonaProposalDTO }`                          |                                                                                                          |

`prompt` is 1–20,000 characters after trim. `maxRounds` is 1–20 when present; default 6 (Q24).

## Decide (US2, US3, Q14)

| Action                  | Input                                                                            | Output                                                                             | Notes                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `decidePersonaProposal` | `{ proposalId: string; decision: 'approve' \| 'decline'; draft?: PersonaDraft }` | `{ proposalId: string; status: PersonaProposalStatus; createdPersonaId?: string }` | Conditional claim on `status = 'proposed'`. On approve, `draft` (if sent) replaces the stored draft, is re-validated, and must be valid. **Q14** |

On approve of a valid draft: create the persona (`origin: 'generator'`), attach any knowledge files, set `created_persona_id`. On decline: no persona, no knowledge, status `declined`.

## Standalone (US4)

No extra start action. The owner opens a one-to-one chat with the builder (seeded if missing). The same decide action applies.

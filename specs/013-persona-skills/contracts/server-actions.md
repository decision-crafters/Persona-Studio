# Server Actions (`'use server'`): Skills (013)

All live in `lib/server/actions/skills.ts`, wrapped in `withOwner()`, and delegate to owner-scoped services in `lib/server/skills/` taking `(db, ownerId, input)`. Errors use `ActionResult<T>` (`unauthorized`, `invalid_input`, `not_found`, `conflict`, `limit_exceeded`, `rate_limited`, `unavailable`, `sign_in_needed`).

## Catalog and enablement (US1, US2)

| Action                   | Input                                                      | Output                                                    | Notes                                                                                 |
| ------------------------ | ---------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `listSkills`             | `{ query?: string }`                                       | `{ skills: SkillSummaryDTO[] }`                           | Owner-scoped; newest first                                                            |
| `getSkill`               | `{ skillId: string }`                                      | `{ skill: SkillSummaryDTO; versions: SkillVersionDTO[] }` | Includes `SKILL.md` for the current pin only after the owner has approved the install |
| `listPersonaSkills`      | `{ personaId: string }`                                    | `{ skills: PersonaSkillDTO[] }`                           | Enabled and disabled rows for that persona                                            |
| `setPersonaSkillEnabled` | `{ personaId: string; skillId: string; enabled: boolean }` | `{ skill: PersonaSkillDTO }`                              | Does not install or run code                                                          |

## Install (US1, C-11, Q14)

| Action                          | Input                                                      | Output                                                                  | Notes                                                                                                               |
| ------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `prepareSkillInstallFromGitHub` | `{ url: string; ref?: string }`                            | `SkillProposalPartData`                                                 | Fetches publicly, validates Agent Skills rules, pins commit + sha256, stores proposed payload. Rate: `skill_upload` |
| `prepareSkillInstallFromZip`    | `{ blobPathname: string }`                                 | `SkillProposalPartData`                                                 | After the upload route; path-escapes rejected                                                                       |
| `decideSkillProposal`           | `{ proposalId: string; decision: 'approve' \| 'decline' }` | `{ proposalId: string; status: SkillProposalStatus; skillId?: string }` | Conditional claim; on install approve, writes `skills` + `skill_versions`. **Q14**                                  |

## Runs (US3, C-11, Q14)

| Action                                  | Input                                                      | Output                                                                 | Notes                            |
| --------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------- |
| `listSkillRuns`                         | `{ personaId?: string; skillId?: string }`                 | `{ runs: SkillRunDTO[] }`                                              |                                  |
| `getSkillRun`                           | `{ skillRunId: string }`                                   | `{ run: SkillRunDTO; outputs: SkillRunOutputDTO[]; logText?: string }` |                                  |
| `decideSkillProposal` (kind `code_run`) | `{ proposalId: string; decision: 'approve' \| 'decline' }` | `{ status; skillRunId?: string }`                                      | First code run of a pin. **Q14** |
| `stopSkillRun`                          | `{ skillRunId: string }`                                   | `{ run: SkillRunDTO }`                                                 | Destroys the sandbox if still up |

Built-in chat tools (`lib/server/skills/propose-tool.ts` and `run-tool.ts`), wired in `turn-core.ts` (**Q14**):

1. `activate_skill({ name })` — loads full `SKILL.md` for an enabled skill into context (no sandbox).
2. `read_skill_file({ name, path })` — reads a referenced file from the pinned snapshot; path must stay inside the skill root.
3. `run_skill_command({ name, command, args? })` — if first code run is unapproved, writes a `code_run` proposal and starts no sandbox; otherwise starts a sandbox, runs one command, returns output, always stops the sandbox. No secrets in the command environment.

## Outputs and artifacts (US5, Q19)

| Action                         | Input                                  | Output                                    | Notes                                                                                                                                                           |
| ------------------------------ | -------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `saveSkillRunOutputAsArtifact` | `{ outputId: string; title?: string }` | `{ artifactId: string; version: number }` | Sets 011 `origin = 'skill_run'` plus skill metadata. Reuses 011 size/approval rules. Never auto-called. Chat delivery still works if 011 is not yet implemented |

## Issue drafts (US4, C-11, Q14)

| Action                   | Input                                                                                                      | Output                                                      | Notes                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------- |
| `listGitHubIssueSources` | `{ personaId: string }`                                                                                    | `{ sources: { toolSourceId; name; canCreate; reason? }[] }` | Persona-scoped; recognized by issue-create tool names (Q12)       |
| `prepareSkillIssue`      | `{ skillRunId: string; toolSourceId: string; fault: SkillIssueFault; repository: string; title?: string }` | preview DTO                                                 | Builds sanitized body; status `prepared`                          |
| `confirmSkillIssue`      | `{ exportId: string }`                                                                                     | `{ status; createdIssueUrl?: string }`                      | Claims `prepared → creating` once; one create-issue call; **Q14** |

## Built-in proposal limits

`MAX_SKILL_PROPOSALS_PER_REPLY` (recommended 3) is counted before `await`, including resumed turns.

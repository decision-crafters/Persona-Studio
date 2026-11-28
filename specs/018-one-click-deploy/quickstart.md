# Quickstart: validating the one-click deploy

**Before:**

- The repository is public (R12 gate 3); the button can't clone a private repository.
- A Vercel account on the **Pro** plan with no Persona Studio project in it, or a team you're happy to add a throwaway project to.
- An Ollama Cloud API key. The two app secrets come from `openssl rand -base64 32` (one each).
- **Afterwards**, delete the throwaway project, and its Neon database and Blob store, from the Vercel dashboard.

**Who:** the owner deploys and enters the values. Keys are never pasted into chat. Claude Code takes the times and writes the record.

| #   | Scenario                               | Steps                                                                                                             | Expected                                                                                                                                                                        |
| --- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | The button URL (FR-001–FR-003, FR-007) | `pnpm vitest run --project unit tests/unit/repo-url.test.ts`                                                      | Passes: the stores and env keys are present, no value is prefilled, and the README link equals `deployUrl()`                                                                    |
| Q2  | Before clicking (SC-003)               | Read the README deploy section and the linked guide section                                                       | Lists what's created, the 4 values, the commands for the secrets, and the Pro plan                                                                                              |
| Q3  | The flow (SC-002)                      | Start a timer; click the README button                                                                            | Vercel offers a Neon database and a private Blob store, asks for exactly the 4 values with the description and the link, and never sends you to sign up elsewhere               |
| Q4  | A usable deployment (FR-006, SC-005)   | Deploy; open the site; complete setup with the owner email; add a persona; upload `tests/fixtures/lighthouse.txt` | The site loads, setup accepts only the owner email, and the upload is Ready. If it shows the storage setup message, record it, apply the guide's fix, and note the time it cost |
| Q5  | First cited answer (SC-001)            | Ask "When was the lamp relit?"; stop the timer at the cited answer                                                | Elapsed time under 15 minutes, recorded under SC-011 in `specs/001…/checklists/r6-release-check.md`                                                                             |
| Q6  | The Hobby plan (FR-010, evidence only) | Optional: start the same button flow from a Hobby account, up to the first build                                  | Record what happens (refused, failed build, or works); no fix in this release                                                                                                   |

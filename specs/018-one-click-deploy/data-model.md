# Data Model: One-click deploy

No database changes. Three artifacts:

## Deploy button URL

Built by `deployUrl(repoUrl)` in `lib/repo-url.ts`. It is `null` unless `repoUrl` is a plain `https://github.com/<owner>/<repo>` (016, unchanged).

| Parameter                         | Value                                                                                                                                         |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `repository-url`                  | the public repository                                                                                                                         |
| `project-name`, `repository-name` | `persona-studio`                                                                                                                              |
| `stores`                          | `[{"type":"integration","integrationSlug":"neon","productSlug":"neon","protocol":"storage"},{"type":"blob","access":"private"}]`, URI-encoded |
| `env`                             | `OLLAMA_API_KEY,BETTER_AUTH_SECRET,APP_ENCRYPTION_KEY,OWNER_EMAIL`                                                                            |
| `envDescription`                  | one sentence (research R4), URI-encoded                                                                                                       |
| `envLink`                         | `<repo>/blob/main/docs/deploy.md#deploy-with-the-button`                                                                                      |

**Rules:**

- no value for any `env` key (no `envDefaults`);
- no secret anywhere in the URL (FR-007);
- the README's button link equals this URL for the public repository.

## Deploy guide section

The `docs/deploy.md` section **Deploy with the button**:

- what the button creates;
- the four values, with where to get the key and one command for each secret;
- the Pro plan;
- any manual step the timed deploy finds necessary;
- importing without the button.

## Deploy record

In `specs/001-grounded-persona-chat/checklists/r6-release-check.md`, under SC-011:

- the date and Vercel plan;
- the start time (button clicked) and the end time (first cited answer shown);
- the elapsed minutes against 15;
- the steps, and the values asked for (names only);
- any manual fix;
- what Hobby did;
- the result.

# Contract: the Deploy button

The address behind **Deploy with Vercel** in the README and on the landing page (016). Built by `deployUrl(repo)` (`lib/repo-url.ts`) for a plain `https://github.com/<owner>/<repo>`, and `null` for anything else.

```text
https://vercel.com/new/clone
  ?repository-url=<repo, URI-encoded>
  &project-name=persona-studio
  &repository-name=persona-studio
  &stores=<URI-encoded JSON, below>
  &env=OLLAMA_API_KEY,BETTER_AUTH_SECRET,APP_ENCRYPTION_KEY,OWNER_EMAIL
  &envDescription=<URI-encoded sentence, below>
  &envLink=<repo>/blob/main/docs/deploy.md%23deploy-with-the-button (URI-encoded)
```

**`stores`** (decoded):

```json
[
  {
    "type": "integration",
    "integrationSlug": "neon",
    "productSlug": "neon",
    "protocol": "storage"
  },
  { "type": "blob", "access": "private" }
]
```

**`envDescription`** (decoded): "Your Ollama Cloud API key, two random app secrets (one command each) and the owner's email. Every other setting is optional."

**Rules:**

- **No `envDefaults`:** every requested value is a secret or personal (FR-007).
- **No other parameters:** no `integration-ids`, `redirect-url` or `demo-*`.
- **The README's button link equals this URL** for `https://github.com/decision-crafters/Persona-Studio`, as checked by the unit test.
- **Order:** parameters appear in the order above, so the URL is stable and diff-friendly.

# Contract: `pnpm benchmark:models` (017)

```sh
pnpm benchmark:models <model-id> [<model-id> ...] [--out <file.md>]
# e.g. pnpm benchmark:models ollama:deepseek-v4.1-flash ollama:kimi-k3.1-pro --out bench.md
```

- **Environment:** the same variables as the app: `OLLAMA_API_KEY` (or `OLLAMA_CLOUD_API_KEY`), `AI_GATEWAY_API_KEY`, `OPENAI_COMPATIBLE_*`. It reads `.env.local` when present. It never prints a key.
- **Behaviour:** each model is benchmarked as its own run, one after another, with the same checks and the same cap as the page. It writes nothing to the database.
- **Output:** a summary table on stdout and, with `--out`, a Markdown report with:
  - the date, the suite version and the models;
  - a per-check table (status, time, reason);
  - the core checks failed for each model.

  Excerpts are redacted (MB3).

- **Exit codes:**
  - `0`: every model passed every core check;
  - `1`: a core check failed for at least one model, and the names are printed;
  - `2`: no key or provider is configured for a named model (no model is called), or a core check errored.
- **CI:** `.github/workflows/benchmark-models.yml` runs with `workflow_dispatch` only. Its input is model ids, the key comes from a repository secret, and the report is uploaded as an artifact. There are no scheduled or pull-request triggers (FR-013).

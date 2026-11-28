# The public demo sandbox (spec 016)

Everything the no-signup **Try it** sandbox runs on the server lives here.

**The rule:** nothing in this folder imports owner-scoped code: repositories, chat, knowledge,
memory, tools, MCP policy, settings writes, or the test mock model. The sandbox answers from
the synthetic content in `content/` only, and stores nothing but rate-limit counters.

- `switch.ts` is the one exception: it reads `workspace_settings.features.demo` for the
  deployment owner, and nothing else.
- ESLint (`no-restricted-imports` in `eslint.config.mjs`) and
  `tests/unit/demo-isolation.test.ts` enforce the rule (research R11, threat rows DM3, DM7).

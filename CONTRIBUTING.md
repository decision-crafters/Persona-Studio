# Contributing to Persona Studio

Thanks for helping. Persona Studio is pre-release; this guide describes how changes are made
today.

## Spec first

Features follow the [Spec Kit](https://github.com/github/spec-kit) workflow. Each feature
lives in `specs/NNN-name/`:

1. **spec.md** — what and why: user stories, requirements, success criteria.
2. **plan.md** — how: design, data model, risks.
3. **tasks.md** — ordered, testable tasks.

Code PRs implement tasks from an agreed `tasks.md`. The project
[constitution](.specify/memory/constitution.md) sets the rules every spec must follow.

## The roadmap

The [roadmap](.specify/memory/roadmap.md) is changed only through the roadmap-write skill
(`.claude/skills/speckit-roadmap-write/SKILL.md`), which keeps its history and bumps its
version. Don't edit it by hand.

## Pull requests

- Keep PRs small and focused: one stage part or one fix. Docs-only PRs are welcome.
- CI must pass: lint, type check, `pnpm format:check` (Prettier), unit tests (Vitest), e2e
  tests (Playwright) and the security checks. Run `pnpm format` before pushing.
- Add or update tests with every behaviour change.
- **Changes to tool permissions, approval cards or memory** need a recorded GitHub
  **Comment** review with written comments from the owner. A merge alone doesn't count as
  that review.

## Data

- Use **synthetic data only** in examples, tests, fixtures and screenshots: no real people,
  brands, private documents, credentials or tenant details.
- Never commit secrets. `.env.example` holds placeholders only.
- Private configuration and integrations stay out of this repository.

## Security

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), never in a public
issue or PR.

## Conduct

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing, you agree your contributions are licensed under the [MIT License](LICENSE).

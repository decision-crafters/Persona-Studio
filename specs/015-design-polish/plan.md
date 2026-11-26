# Implementation Plan: Design polish, with DESIGN.md as the design reference

**Branch**: `spec/015-design-polish` | **Date**: 2026-11-25 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/015-design-polish/spec.md` (Q30 resolved 2026-11-25: adopt DESIGN.md)

## Summary

- **The reference:** write `DESIGN.md` at the repository root in the design.md format. Its tokens sit in front matter; prose explains how to use them.
- **Generated styles:** `pnpm design:tokens` generates `app/design-tokens.css` (the CSS variables) from those tokens, and `app/globals.css` imports it. The hand-written `:root` block goes away, so the tokens are the single source.
- **The check:** `pnpm design:check` runs in CI. It checks:
  - section order and duplicates;
  - token references;
  - WCAG contrast for every text and surface pair and every component;
  - that the generated CSS is up to date;
  - that `globals.css` has no hardcoded colour outside the documented exceptions.

  It needs no new dependency: a small in-repo parser reads the restricted YAML that `DESIGN.md` uses.

- **The audit:** `pnpm design:audit` writes the #196 findings list. For each hardcoded colour, radius and duration, it gives the nearest token and the perceptual distance. The review's #192–#194 items are added to it.
- **The fixes:** they follow in small PRs:
  - US3: persona colour becomes an identity accent only, and there's one primary creation button;
  - US4: display names, and details disclosures for internal values;
  - US5: the #194 bundle.

## Technical Context

**Language/Version**: TypeScript 5, Node.js 24 (as the app); CSS (Tailwind v4)

**Primary Dependencies**: no new dependencies.

- **Existing:** Next.js 16, Tailwind v4 (`@theme inline`), shadcn-style components, Vitest, Playwright with axe.
- **Not added:** the format's official linter, `@google/design.md` 0.4.0, which would pull in `unified`, `remark-*`, `yaml` and `zod@3`. It needs the owner's approval, and the in-repo check covers FR-007 without it (R3).

**Storage**: none. Display names are a code table. No schema change, no migration.

**Testing**:

- **Unit:**
  - the restricted YAML parser;
  - the token resolver (references, cycles);
  - the contrast maths (WCAG relative luminance);
  - the CSS generator (golden output);
  - the check's rules, with a failing fixture for each;
  - the audit's nearest-token matching;
  - `displayModelName`;
  - the pluralisation and date helpers.
- **E2E:**
  - computed styles equal the tokens (SC-006);
  - with a rose persona, primary buttons, focus rings and sliders use the primary colour in the library, editor and chat (SC-003);
  - no raw ids, environment-variable names, token counts or storage filenames until details are opened (SC-004);
  - the #194 items (SC-005);
  - axe at desktop and 360 px (SC-007).

**Target Platform**: as the app.

**Project Type**: a web application, plus Node scripts in `scripts/`.

**Performance Goals**: `design:check` runs in under 2 s, so it fits the CI `check` job.

**Constraints**:

- The current look is kept in US1 and US2: generated values equal today's values.
- Accessibility: 4.5:1 for text, 3:1 for large text and non-text interface parts.
- No new identity, light theme or fonts.

**Scale/Scope**: about 30 colour tokens, 8 type styles, 7 spacing steps, 4 radii, 3 motion tokens and about 10 components. The 2,260-line `globals.css` and about 25 components are touched by the fixes.

## Constitution Check

_GATE: passes before Phase 0; re-checked after Phase 1._

| Principle                                  | How the plan meets it                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| I. Independent open source governance      | `DESIGN.md` is public, format-standard documentation. No new dependency.                                           |
| II. Solo-user-first simplicity             | One reference file, three scripts, no runtime cost.                                                                |
| III. Grounded by default                   | Unchanged. Citations and sources keep their behaviour; US4 shows original file names, which makes sources clearer. |
| IV. The user approves every lasting change | Unchanged. No approval, memory or tool-permission behaviour changes, so no Q14 review is needed.                   |
| V. Privacy boundary                        | Screenshots and fixtures use synthetic personas only (C-13).                                                       |
| VI. Provider-agnostic models               | Display names are presentation only. Model choice is unchanged, and any id still works (derived names).            |
| VII. Serverless-friendly, durable state    | Build-time generation only.                                                                                        |
| VIII. Accessible by default                | Strengthened: contrast is checked for every documented pair in CI, and the axe gate stays at zero.                 |
| IX. Tested behaviour at trust boundaries   | No trust boundary changes. Each check rule and fix has a test.                                                     |

**Result:** passes. There are no violations, so Complexity Tracking stays empty.

**Re-check after Phase 1:** passes.

## Project Structure

### Documentation (this feature)

```text
specs/015-design-polish/
├── plan.md
├── research.md          # R1–R12
├── data-model.md        # the token tree, exceptions, audit findings, display names
├── quickstart.md        # P1–P14
├── audit.md             # produced in PR2 (FR-009)
├── contracts/
│   ├── design-md.md     # the DESIGN.md subset and token names
│   ├── commands.md      # design:tokens, design:check, design:audit
│   └── ui-changes.md    # US3–US5 interface contract
└── checklists/requirements.md
```

### Source Code (repository root)

```text
DESIGN.md                        # the reference (front-matter tokens + 10 sections)
app/design-tokens.css            # GENERATED from DESIGN.md (do not edit)
app/globals.css                  # imports design-tokens.css; :root block removed; hexes → tokens
lib/design/
├── yaml-subset.ts               # restricted YAML parser (R3)
├── tokens.ts                    # load, resolve references, flatten to CSS variable names
├── contrast.ts                  # WCAG 2.x contrast
├── oklab.ts                     # perceptual distance for the audit (R6)
└── rules.ts                     # the check's rules (FR-007, FR-008)
scripts/design-tokens.ts         # pnpm design:tokens
scripts/design-check.ts          # pnpm design:check (CI)
scripts/design-audit.ts          # pnpm design:audit
lib/persona-context.ts           # persona colour → --persona-accent only (US3)
lib/models/display-name.ts       # display names (US4)
lib/format.ts                    # plural(), formatDate() shared helpers (FR-005)
components/…                     # US3–US5 fixes (see contracts/ui-changes.md)
tests/unit/design-*.test.ts, display-name.test.ts, format.test.ts
tests/e2e/design-tokens.spec.ts, design-accent.spec.ts, internal-ids.spec.ts, polish.spec.ts
```

**PR slices:**

1. **PR1, US1:** `DESIGN.md`, the `lib/design/` modules, the generator, `design:check` in CI, and `globals.css` importing the generated file. Values are identical, so the look doesn't change.
2. **PR2, US2:** `design:audit` and `audit.md`. Repeated and near-duplicate hexes in `globals.css` are replaced with tokens, and the remainder documented as exceptions. Then the check's hardcoded-colour rule (FR-008) is turned on.
3. **PR3, US3:** persona colour as identity only, and the library's creation actions.
4. **PR4, US4:** display names, the reply details disclosure, and the Settings self-hosting details.
5. **PR5, US5:** the #194 bundle.
6. **PR6:** docs, the quickstart record, and the roadmap.

## Complexity Tracking

No constitution violations to justify.

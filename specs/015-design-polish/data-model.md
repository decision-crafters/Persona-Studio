# Data Model: Design polish

There is no database change. The "data" here is the token tree in `DESIGN.md`, the things derived from it, and the audit findings.

## Token tree (DESIGN.md front matter)

| Group                 | Shape                                                                         | Rules                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `version`             | `"alpha"`                                                                     | Required, as the format says                                                                                                    |
| `name`, `description` | string                                                                        | `name: Persona Studio`                                                                                                          |
| `colors`              | nested map → colour string (`#rrggbb` or `#rrggbbaa`)                         | Groups: `surface`, `text`, `primary`, `border`, `danger`, `identity`. Each leaf is a hex colour or a `{colors.…}` reference     |
| `typography`          | map name → `{ fontFamily, fontSize, fontWeight, lineHeight, letterSpacing? }` | Sizes in `px`; `lineHeight` a number or `px`                                                                                    |
| `spacing`             | map name → dimension                                                          | `xs`…`3xl`, in `px`                                                                                                             |
| `rounded`             | map name → dimension                                                          | `sm 5px`, `md 7px`, `lg 9px`, `xl 12px`                                                                                         |
| `motion`              | map name → `{ duration, timingFunction, delay? }`                             | `duration` in `ms`                                                                                                              |
| `components`          | map name → properties                                                         | `backgroundColor`, `textColor`, `borderColor`, `rounded`, `padding`, `typography`; each value is a token reference or a literal |

**Validation, done by `design:check`:**

- **Paths:** each top-level key appears once. No path appears twice, including flat/grouped collisions such as `primary-light` beside `primary.light`.
- **References:** every `{…}` reference resolves to a primitive value, except references to typography in `components`. Reference cycles are refused.
- **Syntax:** only the restricted YAML subset (R3).

## Derived: CSS variables (app/design-tokens.css)

| Token path                  | CSS variable                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `colors.surface.background` | `--background`                                                                                                                                                     |
| `colors.text.default`       | `--foreground`                                                                                                                                                     |
| `colors.surface.card`       | `--card`                                                                                                                                                           |
| `colors.surface.popover`    | `--popover`                                                                                                                                                        |
| `colors.primary`            | `--primary`                                                                                                                                                        |
| `colors.text.on-primary`    | `--primary-foreground`                                                                                                                                             |
| `colors.surface.secondary`  | `--secondary`                                                                                                                                                      |
| `colors.text.muted`         | `--muted-foreground`                                                                                                                                               |
| `colors.border.default`     | `--border`                                                                                                                                                         |
| `colors.border.focus`       | `--ring`                                                                                                                                                           |
| `colors.danger`             | `--destructive`                                                                                                                                                    |
| `colors.identity.<name>`    | `--identity-<name>` (the old `--sage`, `--blue`, `--rose` and `--amber` aliases were retired in PR3)                                                               |
| any other `colors.a.b`      | `--a-b` (for example `colors.surface.sidebar` → `--surface-sidebar`, `colors.border.subtle` → `--border-subtle`); never `--color-*`, Tailwind's theme namespace    |
| `rounded.<n>`               | `--rounded-<n>`; `@theme inline` maps Tailwind's `--radius-<n>` onto it (PR1: generating `--radius-*` directly would make the theme variables refer to themselves) |
| `spacing.<n>`               | `--space-<n>`                                                                                                                                                      |
| `motion.<n>`                | `--motion-<n>-duration`, `--motion-<n>-easing`                                                                                                                     |
| `typography.<n>`            | `--font-<n>-family`, `--font-<n>-size`, `--font-<n>-weight`, `--font-<n>-line-height`                                                                              |

The mapping table lives in `lib/design/tokens.ts`. The generator writes the variables in token order, under a header comment naming `DESIGN.md` as the source.

## Documented exception

| Field  | Rules                                     |
| ------ | ----------------------------------------- |
| value  | a colour exactly as it appears in the CSS |
| reason | a short reason, at most 120 characters    |

- **Format:** listed in DESIGN.md's Colors section under `### Exceptions` as `- \`#value\` — reason`.
- **Effect:** the check allows these values in `globals.css`, and no others.

## Audit finding (audit.md row)

| Field         | Values                                                               |
| ------------- | -------------------------------------------------------------------- |
| id            | `A001`…                                                              |
| file:line     | path and line                                                        |
| value         | the hardcoded value                                                  |
| nearest token | a token path, or none                                                |
| distance      | OKLab ΔE, for colours                                                |
| class         | `equal`, `close`, `far` or `review` (the hand-added #192–#194 items) |
| fix           | `tokenise`, `exception`, `US3`, `US4` or `US5`                       |
| status        | `open` or `fixed (PR#)`                                              |

## Display name (code table)

| Field      | Rules                                          |
| ---------- | ---------------------------------------------- |
| id pattern | an exact model id, without its provider prefix |
| name       | the display name, at most 40 characters        |

**Fallback:** `deriveModelName(id)`, the readable form of the id (R9). It is never empty.

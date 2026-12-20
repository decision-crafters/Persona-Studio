# Contract: design commands

## pnpm design:tokens

- **What it does:** reads `DESIGN.md` and writes `app/design-tokens.css` (see data-model.md for the mapping). The output is deterministic, so running it twice gives byte-identical output.
- **Exit codes:**
  - 0: written;
  - 1: DESIGN.md is invalid (a parse error with its line, or an unresolved reference).

## pnpm design:check (CI, in the `check` job after lint)

Each rule prints `file:line rule — message` on failure:

| Rule         | Fails when                                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `sections`   | A `##` section is out of the format's order, or duplicated                                                                                |
| `syntax`     | The front matter uses YAML outside the subset, or a top-level key appears twice                                                           |
| `references` | A `{…}` reference doesn't resolve, points to a group, or forms a cycle                                                                    |
| `contrast`   | A role-based text and surface pair, a component's text and background, or the focus ring on a surface is below the R4 thresholds          |
| `generated`  | `app/design-tokens.css` differs from what `design:tokens` would write                                                                     |
| `hardcoded`  | `app/globals.css`, `components/**/*.tsx` or a mockup file contains a colour that isn't a token reference and isn't a documented exception |
| `redefined`  | `app/globals.css`, outside `@theme inline`, redefines a variable that `app/design-tokens.css` owns                                        |
| `layout`     | `DESIGN.md` has no `layout.content` token, or a mockup page uses another content width                                                    |
| `scale`      | A mockup file uses a type size, spacing step or radius that isn't a token                                                                 |

**Exit codes:**

- 0: all rules pass;
- 1: any rule fails.

The check runs offline, in under 2 s.

## pnpm design:audit [--out specs/015-design-polish/audit.md]

- **What it does:** scans `app/globals.css` and `components/**/*.tsx`, then writes the findings table (data-model.md). Rows already marked `fixed` in an existing `audit.md` are kept.
- **Exit codes:** 0 when every finding is a documented exception; 1 when any hardcoded colour, radius or duration is equal, close or far from a token.

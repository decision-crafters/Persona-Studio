# Research: Design polish, with DESIGN.md as the design reference

## R1 — Where the tokens live in DESIGN.md

- **Decision:** one YAML front-matter block holds every token (`version`, `name`, `description`, `colors`, `typography`, `spacing`, `rounded`, `motion`, `components`). The ten prose sections follow in the format's order.
- **Why:** the format allows front matter or fenced `yaml` blocks. One block means one parse and one place to edit, and every top-level key appears once, as the format requires.
- **Alternatives:** blocks spread through the sections read well, but every edit means hunting across the file. Rejected for the first version.

## R2 — The tokens are the source; the CSS is generated

- **Decision:** `pnpm design:tokens` writes `app/design-tokens.css`, which has a generated-file header and is never edited by hand.
  - It defines the variable names the app already uses, so no component changes in US1: `--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--primary-foreground`, `--secondary`, `--muted-foreground`, `--border`, `--destructive`, the identity hues, and `--radius-*`.
  - It adds new ones named by their token path without the group prefix: `--surface-sidebar`, `--border-subtle`, `--space-*`, `--motion-*`, `--font-*`. It never uses the `--color-*` prefix, which is Tailwind v4's theme namespace (analyze I1).
  - `app/globals.css` imports it, and its own `:root` block and literal `--radius-*` values are removed. The `@theme inline` block maps Tailwind names to the variables, as today.
- **Why:** FR-006 asks for one place, and a generated file can't drift silently, because the check regenerates it and compares.
- **Alternatives:**
  - _A hand-maintained CSS file checked against DESIGN.md:_ two sources to edit. Rejected.
  - _A JSON token file plus DESIGN.md:_ the format's point is that DESIGN.md is the source. Rejected.

## R3 — Checking without new dependencies

- **Decision:** `lib/design/yaml-subset.ts` parses the restricted YAML that `DESIGN.md` uses:
  - nested maps by 2-space indentation;
  - scalars (strings with or without quotes, numbers);
  - `#` comments.

  Anything else (lists, anchors, flow maps, multi-line strings) is refused with a line number, and `DESIGN.md` documents the restriction in a comment. The parser is about 100 lines and tested.

- **The official linter:** `@google/design.md` 0.4.0 (bin `design.md`) would add `unified`, `remark-*`, `yaml` and `zod@3`. AGENTS.md needs the owner's approval for new dependencies. If it's approved later, `design:check` runs it as well, and the restricted file stays valid for it.
- **Alternatives:**
  - _Import a transitive copy of a YAML library:_ fragile, and an undeclared dependency. Rejected.

## R4 — Contrast pairs

- **Decision:** the check computes WCAG 2.x contrast for:
  - **role-based text pairs** (analyze C1): the body text tokens (`text.default`, `text.muted`, `text.danger`) on every `colors.surface.*` token, needing 4.5:1. `text.on-primary` is checked only on `colors.primary`, because it is the text colour for primary buttons and is dark by design (about 1.1:1 on the dark surfaces). Any other pairing has to appear in a component to be checked;
  - every component's `textColor` on its `backgroundColor`, needing 4.5:1 (3:1 when its type token is large, at least 18.66 px bold or 24 px);
  - `colors.border.focus` (the ring) on every surface, needing 3:1 (non-text, WCAG 1.4.11).

  Translucent colours are composited on their surface before measuring.

- **Redefinitions (analyze U1):** outside `@theme inline`, `app/globals.css` must not redefine a variable that `app/design-tokens.css` owns (for example `--primary: var(--rose)`). The check's `redefined` rule fails on it, so a changed style value can't bypass the tokens.

- **Why:** this covers FR-007's documented pairs without hand-listing every combination.
- **Current values (computed 2026-11-25):**
  - muted text `#92958e` is 6.03:1 on the background, 5.58:1 on a card, 5.10:1 on a popover, and **4.72:1 on the secondary surface**, the tightest pair;
  - `#222b18` on the primary is 9.83:1;
  - the primary on the background is 12.24:1.

  The first version is expected to pass. If a live pair fails, the token is adjusted minimally and the change recorded (it's then a fix, not a redesign).

## R5 — Token names and roles

- **Decision:**
  - **Colours:**
    - `surface.{background, card, popover, sidebar, secondary}`;
    - `text.{default, muted, on-primary, danger}`;
    - `primary`, `border.{default, subtle, focus}`, `danger`;
    - `identity.{sage, blue, rose, amber, …}`, the persona identity palette. The existing named hues get the role FR-003 asks for. The rest of the persona palette in `lib/personas.tsx` is added here.
  - **Typography:** `body` (Arial 14/1.5), `label` (12), `caption` (11), and the live Georgia sizes (analyze I2): `heading-xl` 34 (page titles, `.heading-row h1`), `heading-md` 21 (card and section headings), `heading-sm` 18 (the nav section label), plus `mono`. The Georgia 12 px Notion icon becomes a `label` variant or a documented exception, decided in the audit.
  - **Spacing:** `xs 4`, `sm 8`, `md 12`, `lg 16`, `xl 24`, `2xl 32`, `3xl 48`.
  - **Rounded:** `sm 5`, `md 7`, `lg 9`, `xl 12` (as live).
  - **Motion:** `fast 180ms ease` (buttons) and `base 200ms ease` (card hover). Reduced motion stays a CSS `prefers-reduced-motion` rule, not a token (analyze I4).
  - **Components:** `button-primary`, `button-secondary`, `button-ghost`, `input`, `input-invalid`, `card`, `tab`, `tab-active`, `badge`, `empty-state`, `skeleton`.
- **Why:** the names follow the format's examples and the roles the review asked for: one primary, and identity colours kept apart.

## R6 — The audit: matching hardcoded values to tokens

- **Decision:** `pnpm design:audit` scans `app/globals.css` and `components/**/*.tsx` for:
  - hex and `rgb()` colours (skipping `#123`-style issue references in comments);
  - `border-radius` and `transition` values.

  Each value is matched to its nearest token by OKLab distance (ΔE):
  - **equal** (ΔE < 0.005): replace with the token;
  - **close** (< 0.03): merge into the token, which changes the colour imperceptibly;
  - **far**: review it, then either add a token or document it as an exception.

  It writes `specs/015-design-polish/audit.md`, a table of file, line, value, nearest token, distance and proposed fix. The #192–#194 items are added by hand with their files.

- **Tint rule (added in PR2):** a background merges into a token only when it also keeps its tint, meaning the OKLab chroma changes by less than 0.006. OKLab distance alone let olive dark fills merge into neutral greys, and on a large area (the chat composer, a selected row) the lost tint was visible. Text and borders are thin, so distance alone is enough for them. The audit compares a value only with tokens of the same role, and translucent values only with tokens of the same opacity.
- **Why:** with 174 distinct hexes, it has to be measured, not done by eye. OKLab distance tracks visible difference closely enough for this (CIEDE2000 is unnecessary at these thresholds).
- **Exceptions:** listed in a `DESIGN.md` Colors subsection, "Exceptions", as ``- `#value` — reason`` lines (the data-model format). The check reads them, and the target is 20 or fewer (SC-002).

## R7 — Persona colour as identity only (US3)

- **Decision:** `personaStyle()` sets only `--persona-accent`, plus `--persona-accent-text`, the readable text colour for the accent, picked by contrast. It no longer sets `--primary` or `--ring`. It is used in 11 places.
  - **Identity marks** (the avatar ring, the name in the conversation header, the persona chip in rooms, the tool and proposal card edge) use `var(--persona-accent)`.
  - **Sliders and focus rings** keep `--primary` and `--ring`.
  - Each of the 11 call sites is checked for a primary-coloured element that was relying on the override.
- **Close to the primary:** when the persona's colour is within ΔE 0.05 of the primary, identity marks also get a 1 px `--border-default` outline, so a primary button beside them still reads as the primary.

## R8 — One creation path (US3)

- **Decision:** the library header becomes:
  - **New persona**, the primary button;
  - **Quick create**, a secondary button described by visible text, "Quick create starts a persona from just a name.", which matches what it does: the dialog takes only a name. The earlier wording, "Describe a persona in a sentence…", was wrong (corrected in PR3);
  - **Rooms**, an outline link, renamed from "New room" because it opens the list. Creating a room stays on `/rooms`.

  The sidebar's icon trigger keeps the same accessible name as the header's Quick create.

- **Alternatives:**
  - _Make "New room" open a create-room dialog from the library:_ more code, and a second place to create rooms. Rejected for now.

## R9 — Display names (US4)

- **Decision:** `lib/models/display-name.ts` provides `displayModelName(id)`:
  - a table for the known models (the Ollama Cloud defaults, the 017 benchmarked models, the gateway favourites);
  - otherwise a derived name:
    - drop the provider prefix;
    - split on `-`, `_` and `:`, and also at a letter-to-digit boundary (`gemma4` → `gemma 4`, analyze I3);
    - keep version and size groups whole (`v4.1` stays one word, `31b` → `31B`);
    - title-case the words.

  It is used in:
  - the model picker's labels (`settings-service` `label`);
  - the chat footer and the transcript kicker, where the CSS `text-transform` is removed so the casing matches;
  - Settings → Models.

  The raw id stays available in the reply details and the picker's tooltip.

- **Reply details:** a "Details" disclosure on each completed assistant reply shows the model id and the token counts. `formatUsage` is unchanged, just moved.
- **Settings:** environment-variable names move into a closed "Details for self-hosting" disclosure.
- **Research copy:** tool slugs become the tool's display name, and "spends the service's credits" becomes "uses the tool's own allowance".
- **Knowledge sources:** the upload path is checked for where a storage name can become the title. New uploads keep the original file name (`File.name`, sanitised). Existing titles aren't migrated; the owner can rename a source if renaming exists, otherwise this is noted as a limitation.

## R10 — The #194 bundle (US5)

Each item maps to one change:

| Item              | Change                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Breadcrumbs       | Add `/artifacts` and research routes to `studio-topbar`                                                                                     |
| Duplicate "You"   | Drop the bold name on the owner's own messages; keep the muted "You · time"                                                                 |
| Two selected tabs | Fix the `line` variant's `after` pseudo-element in `components/ui/tabs.tsx` so only `data-active` draws the underline; a unit and e2e check |
| Empty states      | Separate copy for "no results for your search" and "no personas with updates", in `persona-studio.tsx`                                      |
| Versions tab      | Skip `changes` entries equal to the origin label (`persona-portability.tsx`)                                                                |
| Help text         | Update `studio-shell.tsx`                                                                                                                   |
| Sidebar rows      | Fixed height, one line, `text-overflow: ellipsis` with the full name in `title`                                                             |
| Research Delete   | A fixed action column                                                                                                                       |
| Filters           | Artifacts filters apply immediately (Runs' pattern); remove "Apply filters"                                                                 |
| Room composer     | Explain "Send" and "Discuss" with help text                                                                                                 |
| New persona form  | Placeholders and hints; a neutral placeholder avatar                                                                                        |
| Loading           | Skeleton components from the `skeleton` token                                                                                               |
| Workspace control | One entry (Account details); the switcher look is removed                                                                                   |
| Start research    | A hint naming what's missing                                                                                                                |
| Tagline           | One product tagline in `app/layout.tsx` and `app/page.tsx` (FR-005)                                                                         |

## R11 — Showing the look didn't change (SC-006)

- **Decision:** an e2e test reads `getComputedStyle` for key elements (the body, a card, a primary button, muted text, a tab, a badge) on the library, editor, chat and Settings, and compares them with the token values. It runs in CI on every platform.
- **Screenshots:** a before-and-after screenshot pair for each page is taken locally once and recorded in the quickstart (P3), not committed as CI baselines, because pixel baselines differ between macOS and Linux.

## R12 — Shared text helpers (FR-005)

- **Decision:** `lib/format.ts` provides:
  - `plural(n, "source")` → "1 source", "2 sources";
  - `formatDate` and `formatDateTime`, which use the existing `LocalTime` conventions.

  The audit lists every hand-made plural and raw ISO timestamp, and each is replaced in the fix it belongs to.

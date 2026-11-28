---
description: "Tasks for 015 design polish"
---

# Tasks: Design polish, with DESIGN.md as the design reference

**Input**: design documents from `specs/015-design-polish/` ([plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)).

**Prerequisites**: spec (Q30 resolved 2026-11-25) and plan (R1–R12).

**Tests**: required (constitution IX, AGENTS.md "Tests first"). Each test task is written first and seen failing before its implementation.

**Organization**: tasks are grouped by user story. The PR slices follow [plan.md](./plan.md):

- **PR1:** Phases 1–2 and US1 (DESIGN.md, the check, the generated CSS; no visual change).
- **PR2:** US2 (the audit and tokenising `globals.css`; the `hardcoded` rule turned on).
- **PR3:** US3 (one accent, one creation path).
- **PR4:** US4 (display names and details views).
- **PR5:** US5 (the #194 bundle).
- **PR6:** Polish (docs, the quickstart record, the roadmap).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks).
- **[Story]**: US1–US5 from spec.md. Setup, Foundational and Polish tasks have no story label.

## Path conventions

The app is a single Next.js project at the repository root. Shared code goes in `lib/`, scripts in `scripts/`, components in `components/`, and tests in `tests/{unit,e2e}/`.

---

## Phase 1: Setup

**Purpose**: script entries and folders. No new dependencies (plan, R3).

- [x] T001 Add the scripts `design:tokens` (`tsx scripts/design-tokens.ts`), `design:check` (`tsx scripts/design-check.ts`) and `design:audit` (`tsx scripts/design-audit.ts`) to `package.json`, and create `lib/design/`.
- [x] T002 Record the "before" screenshots of the library, a persona editor, chat and Settings at 1280×800, using synthetic personas (C-13). Save them in a gitignored `.design-baseline/` folder (add it to `.gitignore`), so a later session can compare, for quickstart P3 (R11).

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the pure modules the check, the generator and the audit share. Every story depends on these.

- [x] T003 [P] Write `tests/unit/design-yaml-subset.test.ts`, failing first. It must:
  - parse nested maps (2-space indentation), quoted and bare string scalars, numbers and `#` comments;
  - refuse lists, anchors, flow maps (`{ }`) and multi-line strings, giving the line number in the error;
  - refuse a duplicate key within one map.
- [x] T004 [P] Write `tests/unit/design-contrast.test.ts`, failing first. It must check:
  - the WCAG 2.x relative luminance and ratio, against known pairs (`#92958e` on `#131515` = 6.03, `#222b18` on `#c6db9d` = 9.83, `#92958e` on `#282b27` = 4.72, to 2 decimals);
  - `#rrggbbaa` composited on its surface before measuring;
  - large-text detection (≥ 24 px, or ≥ 18.66 px at weight ≥ 700).
- [x] T005 [P] Write `tests/unit/design-oklab.test.ts`, failing first. Identical colours give ΔE 0, and the thresholds sort test colours correctly: equal is `< 0.005`, close is `< 0.03`, anything else is far.
- [x] T006 [P] Implement `lib/design/yaml-subset.ts` so that T003 passes.
- [x] T007 [P] Implement `lib/design/contrast.ts` so that T004 passes.
- [x] T008 [P] Implement `lib/design/oklab.ts` so that T005 passes.
- [x] T009 Write `tests/unit/design-tokens.test.ts`, failing first. It covers loading DESIGN.md text:
  - splitting the front matter from the body;
  - the `##` section list, with line numbers;
  - resolving `{path}` references, refusing a missing target, a group target (except typography in `components`) and cycles;
  - the flat/grouped collision (`primary-light` beside `primary.light`);
  - flattening to CSS variables with the mapping table in data-model.md (`colors.surface.background` → `--background`, …, `colors.identity.<name>` → `--identity-<name>` plus the `--sage`, `--blue`, `--rose` and `--amber` aliases, `rounded.<n>` → `--radius-<n>`, `spacing.<n>` → `--space-<n>`, `motion.<n>` → `--motion-<n>-duration` and `--motion-<n>-easing`, `typography.<n>` → `--font-<n>-*`);
  - the generator's golden output for a small fixture.
- [x] T010 Implement `lib/design/tokens.ts` (`loadDesign`, `resolve`, `toCssVariables`, `renderTokensCss`) so that T009 passes. The output must be deterministic: running it twice gives byte-identical output.
- [x] T011 Write `tests/unit/design-rules.test.ts`, failing first. It has one passing fixture, plus a failing fixture for each rule in contracts/commands.md:
  - `sections`, for the format's order, duplicates, and the "also" names (Brand & Style, Layout & Spacing, Elevation, Motion);
  - `syntax`;
  - `references`;
  - `contrast`, with R4's three pair kinds. The role-based text pairs include a passing fixture where `text.on-primary` is dark and only checked on `colors.primary`, and a failing one where muted text is too dim on a surface;
  - `generated`;
  - `hardcoded`: allows `var(--…)` and the documented `### Exceptions`, and ignores `#123`-style issue references inside CSS comments;
  - `redefined`: fails when `globals.css`, outside `@theme inline`, redefines a variable that the generated file owns (for example `--primary: var(--rose)`).

  Each failure prints `file:line rule — message`.

- [x] T012 Implement `lib/design/rules.ts` so that T011 passes. The `hardcoded` rule takes an `enabled` flag; it is off until T027.

**Checkpoint**: the shared modules are tested. The stories can start.

---

## Phase 3: User Story 1 - One written design reference (Priority: P1) 🎯 MVP

**Goal**: `DESIGN.md` exists in the design.md format and records today's values. The app's style variables are generated from it, and CI checks it.

**Independent Test**: `pnpm design:check` passes. Changing `app/design-tokens.css` by hand makes it fail. The look doesn't change (quickstart P1–P5).

### Tests for User Story 1

- [x] T013 [P] [US1] Write `tests/unit/design-commands.test.ts`, failing first. Using temporary files, check that:
  - `design:tokens` writes the CSS and exits 1 on an invalid DESIGN.md;
  - `design:check` exits 0 on the repository and 1 when the generated file was hand-edited.

  Export `main(argv, deps)` from both scripts so they can be tested.

- [x] T014 [P] [US1] Write `tests/e2e/design-tokens.spec.ts`, failing first. On the library, a persona editor, chat and Settings, it reads `getComputedStyle` for:
  - the body background and colour;
  - a card's background and border;
  - a primary button's background and text;
  - muted text;
  - an active tab;
  - a badge.

  It compares them with the token values parsed from `DESIGN.md` (SC-006, R11). Use synthetic personas.

### Implementation for User Story 1

- [x] T015 [US1] Write `DESIGN.md` at the repository root (contracts/design-md.md).
  - **Front matter:** `version: alpha`, `name: Persona Studio`, a description, and every token group from research R5, with the live values from `app/globals.css`: surfaces `#131515`, `#1b1d1c`, `#222522`, sidebar `#101211`, secondary `#282b27`; text `#e9e9e4`, `#92958e`, on-primary `#222b18`, danger text `#f0a8a0`; primary `#c6db9d`; borders `#30332e` and `#272a26`, focus `{colors.primary}`; danger `#d78d87`; identity sage `#b6c99d`, blue `#a0b9c7`, rose `#c0a3b0`, amber `#cab992`, plus the preset accents from `PRESET_ACCENTS` in `lib/server/repos/personas.ts`; radii `5/7/9/12px`; motion `180ms` and `200ms ease`; typography body Arial 14 px, headings Georgia 400 at the live sizes `heading-xl` 34, `heading-md` 21 and `heading-sm` 18; spacing `xs 4` to `3xl 48`; the components listed in R5.
  - **Sections:** the ten sections, in order. Colors states the primary-versus-identity rule (FR-003, FR-010) and has an empty `### Exceptions` list. Voice & Content Strategy covers terminology, plurals, dates, empty, loading and error copy, one tagline, and no internal ids (FR-005). Components lists states including non-browser validation (FR-004).
  - **Restriction:** a comment at the top of the front matter notes the YAML subset (R3).
- [x] T016 [US1] Implement `scripts/design-tokens.ts`, which reads `DESIGN.md` and writes `app/design-tokens.css` with a "GENERATED from DESIGN.md — do not edit; run pnpm design:tokens" header.
- [x] T017 [US1] Implement `scripts/design-check.ts`, which runs every rule in `lib/design/rules.ts` against `DESIGN.md`, `app/design-tokens.css` and `app/globals.css`. Exit 0 or 1, offline, under 2 s.
- [x] T018 [US1] Run `pnpm design:tokens`. In `app/globals.css`:
  - add `@import "./design-tokens.css";` after the Tailwind imports;
  - remove the hand-written `:root` colour block and the literal `--radius-*` values from `@theme inline`, mapping them to `var(--radius-*)`;
  - map `--color-destructive` in `@theme inline` to `var(--destructive)` instead of the literal `#d78d87`;
  - keep `color-scheme: dark`.

  Check visually against T002, then confirm T013 and T014 pass.

- [x] T019 [US1] Add `- run: pnpm design:check` after `pnpm lint` in `.github/workflows/ci.yml`.
- [x] T020 [US1] If T017 reports a live pair below the R4 thresholds, adjust that token minimally, record the change and its reason in DESIGN.md's Colors section, and re-run T014.

**Checkpoint**: PR1. DESIGN.md is the source, CI checks it, and the look is unchanged.

**PR1 notes (2026-11-25):**

- **Pixel-identical:** the before-and-after screenshots of the library, editor, chat and Settings are identical (T002/T018).
- **T014 scope:** it checks every generated variable at each page's root, plus the body and the primary button. Cards, tabs and badges read those same variables.
- **T020:** no live pair is below the R4 thresholds, so no token changed.
- **Radius names:** `rounded.<n>` generates `--rounded-<n>`, and `@theme inline` maps `--radius-<n>` onto it (data-model.md).

---

## Phase 4: User Story 2 - An audit of where the code departs from the reference (Priority: P1)

**Goal**: a measured findings list (#196), with `globals.css` brought onto the tokens.

**Independent Test**: `audit.md` lists every hardcoded value with its class and fix. After tokenising, `globals.css` has 20 or fewer hex values, all documented exceptions. `design:check` passes with the `hardcoded` rule on (quickstart P6 and P7).

### Tests for User Story 2

- [x] T021 [P] [US2] Write `tests/unit/design-audit.test.ts`, failing first. Using a fixture CSS and TSX, the scan finds:
  - hex and `rgb()` colours, `border-radius` and `transition` values, skipping `#123` issue references in comments;
  - the class (`equal`, `close`, `far`) of each, with its nearest token by OKLab.

  An existing `audit.md`'s `fixed` rows are kept. Rows have the data-model.md fields: `id A001…`, `file:line`, `value`, `nearest token`, `distance`, `class`, `fix ∈ tokenise|exception|US3|US4|US5`, `status`.

### Implementation for User Story 2

- [x] T022 [US2] Implement `scripts/design-audit.ts` so that T021 passes. It writes `specs/015-design-polish/audit.md`.
- [x] T023 [US2] Run `pnpm design:audit`.
  - **Hand-added rows:** add every item from #192, #193 and #194 to `audit.md`, with its file and fix (US3, US4 or US5) and class `review`.
  - **Text helpers:** also add every hand-made plural ("1 sources"-style) and every raw ISO timestamp rendered to users, with its file.
- [x] T024 [US2] Tokenise `app/globals.css`:
  - replace `equal` colours with their `var(--…)` tokens;
  - merge `close` colours into their tokens;
  - for `far` colours, either add a token to DESIGN.md (a new role, documented) or list it under `### Exceptions` with a reason of at most 120 characters.

  Do the same for radii (onto `--radius-*`) and transitions (onto `--motion-*`). Regenerate the tokens.

- [x] T025 [US2] Re-run T014 and compare with the T002 screenshots. Only the merged `close` colours may differ, and imperceptibly; record any visible change in `audit.md`.
- [x] T026 [US2] Mark the tokenised rows `fixed (PR#)` in `audit.md`. Confirm the hex values left in `globals.css` number 20 or fewer, all exceptions (SC-002).
- [x] T027 [US2] Turn on the `hardcoded` rule in `scripts/design-check.ts`. Confirm that adding `color: #123456` to `globals.css` fails the check (quickstart P7), then revert.

**Checkpoint**: PR2. The stylesheet is on the tokens, and the audit lists the remaining US3–US5 work.

**PR2 notes (2026-11-25):**

- **Tokenised:** 211 of 228 values. 17 uses of 16 colours are documented exceptions, within the target of 20 or fewer.
- **New tokens:** text shades, fills (including the olive fills), borders, overlays, identity tints, two radii and the `alert-danger` component.
- **Tint rule:** a background merges only when it keeps its tint (research R6). It was added after the first pass greyed the chat composer.
- **Visual change:** about 94% of changed pixels move by less than 4 of 255. The rest are antialiased edges where a radius moved by 1px (`audit.md`).
- **Contrast:** the check now covers the other text shades on the reading surfaces.
- **Accessibility:** the breadcrumb separator is `aria-hidden`. `text.subtle` was lightened to `#848f79` after the axe gate caught the composer footer at 4.33:1.
- **Review items:** R01–R30 in `audit.md`, including three hand-made plurals, raw ISO dates in the memory panel, six separate date formatters, and much 8–10px text (R30).

---

## Phase 5: User Story 3 - One accent and one way to create (Priority: P2)

**Goal**: persona colour marks identity only, and the library has one primary creation action (#192).

**Independent Test**: with a rose persona, primary buttons, focus rings and sliders match `--primary` in the library, editor and chat. The library has exactly one primary button (quickstart P8 and P9).

### Tests for User Story 3

- [x] T028 [P] [US3] Write `tests/unit/persona-context.test.ts`, failing first. `personaStyle()` returns only `--persona-accent` and `--persona-accent-text` (the readable text colour for the accent, chosen by contrast), and never `--primary` or `--ring`. For every `PRESET_ACCENTS` colour and for arbitrary ones (`#ffffff`, `#000000`, `#808080`, `#ff00ff`), `--persona-accent-text` is at least 4.5:1 on `--persona-accent` (analyze U2).
- [x] T029 [P] [US3] Write `tests/e2e/design-accent.spec.ts`, failing first. Create a persona with accent `#c0a3b0`. In the library, editor and chat, Save, Send, New conversation and the slider (`accent-color`) all compute to the primary token, and so does the focus ring of a focused button. The avatar ring and the conversation header's name compute to `#c0a3b0`. The library header has exactly one primary button, named "New persona". Run axe at desktop and 360 px.

### Implementation for User Story 3

- [x] T030 [US3] Change `personaStyle()` in `lib/persona-context.ts` to set only `--persona-accent` and `--persona-accent-text`. Add a 1 px `--border` outline on identity marks when the accent is within OKLab ΔE 0.05 of the primary (R7).
- [x] T031 [US3] Go through the 11 `personaStyle()` call sites (`components/studio-editor.tsx`, `persona-context-panel.tsx`, `persona-studio.tsx`, `chat/chat-page.tsx`, `chat/tool-call-card.tsx` ×2, `chat/memory-proposal-card.tsx`, `chat/schedule-proposal-card.tsx`, `artifacts/artifact-proposal-card.tsx`, `drive/drive-proposal-card.tsx`) and the CSS they rely on.
  - **Identity marks** (avatar ring, header name, room chip, card edge) use `var(--persona-accent)`.
  - **Everything else** uses the primary.
  - Update the matching `audit.md` rows.
- [x] T032 [US3] Rework the library header in `components/persona-studio.tsx`:
  - **New persona:** the only primary button;
  - **Quick create:** `variant="outline"`, labelled "Quick create", with the visible description "Describe a persona in a sentence and we'll draft it." Match the dialog title in `components/library/quick-create-dialog.tsx`;
  - **Rooms:** "New room" becomes an outline link named "Rooms".

  The sidebar trigger in `components/studio-sidebar.tsx` keeps an accessible name that contains "Quick create".

- [x] T033 [US3] Give each of DESIGN.md's identity hues a documented role (FR-003). Remove `--sage`, `--blue`, `--rose` and `--amber` from any non-identity use found by the audit, then drop those aliases from the generator once unused. Run T028, T029 and `design:check`.

**Checkpoint**: PR3. One accent, one creation path. 016 (the landing demo) can resume after this.

**PR3 notes (2026-11-26):**

- **`personaStyle()`** sets only `--persona-accent` and `--persona-accent-text`. The readable text colour is chosen by contrast; the tests check 4.5:1 or better on every preset and on white, black, mid-grey and magenta.
- **Identity marks:** the avatar's initials use that text colour, and an avatar whose colour is close to the primary gets a thin neutral ring.
- **Focus outlines:** the citation chip and reply image outlines use `--ring`, not the persona's colour.
- **`lib/design/token-values.ts`:** `design:tokens` also generates this typed map of the same values for code. The `generated` rule keeps it in sync, so no hex values are copied into code.
- **Aliases:** the `--sage`, `--blue`, `--rose` and `--amber` aliases are retired; the card name colours use `--identity-*`.
- **Library header:** "New persona" is the only primary button, "New room" is renamed "Rooms" (it opens the list), and Quick create is described by visible text linked with `aria-describedby`: "Quick create starts a persona from just a name."
- **A correction:** research R8's description ("Describe a persona in a sentence…") was wrong; Quick create takes only a name.
- **The audit** now also scans `lib/**/*.tsx`, which is where `Portrait` lives.

---

## Phase 6: User Story 4 - Friendly names instead of internal identifiers (Priority: P2)

**Goal**: display names, with internal values behind details views (#193).

**Independent Test**: on the chat, Settings and knowledge pages, no raw model id, environment-variable name, token count or storage filename is visible until a details view is opened (quickstart P10–P12).

### Tests for User Story 4

- [x] T034 [P] [US4] Write `tests/unit/display-name.test.ts`, failing first. `displayModelName`:
  - maps the table entries, so `ollama:deepseek-v4.1-flash` → "DeepSeek V4.1 Flash";
  - derives a name otherwise: `gemma4:31b` → "Gemma 4 31B", and `openai-compatible:my-model` → "My Model";
  - never returns an empty string;
  - keeps names to 40 characters or fewer.
- [x] T035 [P] [US4] Write `tests/e2e/internal-ids.spec.ts`, failing first. After a mock chat reply:
  - the footer, the transcript kicker and the picker show the display name in the same casing;
  - no `ollama:`-style id and no "tokens" text is visible until the reply's **Details** is opened, which then shows both;
  - Settings shows no env-var names (`OLLAMA_API_KEY`, `OPENAI_COMPATIBLE_BASE_URL`, …) until "Details for self-hosting" is opened;
  - an uploaded synthetic `Quarterly plan.pdf` shows under that name as a source and in a citation.

### Implementation for User Story 4

- [x] T036 [US4] Implement `lib/models/display-name.ts`, with the table (Ollama Cloud defaults, the 017 benchmarked models) and `deriveModelName`, so that T034 passes.
- [x] T037 [US4] Use display names in:
  - the model picker labels (`lib/server/settings-service.ts` `label`, the id kept for a tooltip in `components/model-picker.tsx`);
  - the chat `modeLabel` (`components/studio-chat.tsx`);
  - the composer footer (`components/chat/composer.tsx`);
  - the transcript kicker (`components/chat/transcript.tsx`; remove `.toUpperCase()` and use CSS `text-transform` only if DESIGN.md's typography says so);
  - Settings → Models (`components/settings/models-benchmark.tsx`).
- [x] T038 [US4] Move `formatUsage()` output and the model id into a **Details** disclosure on completed assistant replies in `components/chat/message-item.tsx`. It must be keyboard operable, with an accessible name containing "Details".
- [x] T039 [US4] In `components/settings-panel.tsx`, replace env-var names in definitions and empty states with plain wording, and add a closed "Details for self-hosting" disclosure listing them.
- [x] T040 [US4] In `components/research/start-run-form.tsx`, use tool display names, and replace "spends the service's credits" with "uses the tool's own allowance".
- [x] T041 [US4] Find where an upload's title can become a storage or hash-like name (`lib/server/knowledge-service.ts`, the upload route, `components/knowledge-panel.tsx`), and keep the sanitised original `File.name` as the title for new uploads. Record in `audit.md` whether existing sources can be renamed; if they can't, note it as a known limitation. Confirm T035 passes.

**Checkpoint**: PR4. No internal identifiers in the main interface.

**PR4 notes (2026-11-26):**

- **Display names:** `lib/models/display-name.ts` gives the friendly name from a table of known models, or a readable form of the id. Provider prefixes and the `:cloud` and `:latest` tags are dropped, sizes are upper-cased, and a name is split from its version (`gemma4` → "Gemma 4"). Names are at most 40 characters.
- **Chat:** the footer shows "Live · <display name>" (`lib/chat/mode-label.ts`, unit-tested). The transcript kicker shows only the mode ("A NEW PERSPECTIVE · LIVE"), so the model appears once, in one casing, instead of the kicker's uppercase copy of the id.
- **Details:** each completed reply has a keyboard-operable **Details** disclosure holding the model id and the token counts.
- **Settings:**
  - **Model providers:** environment-variable names move into a closed "Details for self-hosting" section, which also names `AI_GATEWAY_API_KEY` and `OPENAI_COMPATIBLE_API_KEY`.
  - **Models (the benchmark section):** display names lead, with the exact id as a secondary line, because that's where owners choose between providers.
- **Research form:** options use readable tool names (`lib/tool-name.ts`), and "spends the service's credits" is now "uses the tool's own allowance". The consent sentences in `lib/server/runs/research/grant.ts` are **unchanged**: they're part of the permission grant, and changing them would need the owner's Q14 review.
- **T041:** no code change was needed. An upload's title is already the original `File.name` (`components/knowledge-panel.tsx`), stored as is. The hash-like titles in the review were the files' own names. Sources can't be renamed (a known limitation).
- **T035 coverage:** the checks are spread across the updated e2e specs instead of a new `internal-ids.spec.ts`:
  - `grounded-chat.spec.ts`: tokens are hidden until Details is opened;
  - `settings.spec.ts`: env-var names are hidden until the self-hosting details are opened;
  - `model-benchmarks.spec.ts`: display names;
  - `research.spec.ts`: readable tool names.

  The chat label has unit tests, because the e2e mock model has no id to name.

---

## Phase 7: User Story 5 - Navigation, tabs and empty states that make sense (Priority: P3)

**Goal**: the #194 bundle, using shared components and tokens (research R10).

**Independent Test**: `tests/e2e/polish.spec.ts` covers each item in R10 (quickstart P13).

### Tests for User Story 5

- [x] T042 [P] [US5] Write `tests/unit/format.test.ts`, failing first. `plural(1, "source")` gives "1 source" and `plural(2, "source")` gives "2 sources", including irregular forms passed in. `formatDate` and `formatDateTime` follow `components/local-time.tsx`'s conventions and never output raw ISO.
- [x] T043 [P] [US5] Write `tests/e2e/polish.spec.ts`, failing first. It checks:
  - the breadcrumb reads "Artifacts" on `/artifacts` and names research pages;
  - one name per owner message;
  - after five tab switches in the editor, exactly one tab has the selected style;
  - "With updates" with none shows "No personas have updates";
  - the Versions tab shows "Created" once;
  - the help text no longer says rooms are coming;
  - a long persona name is truncated in the sidebar and its row height is fixed;
  - Research's Delete buttons line up in one column;
  - Artifacts filters apply without an Apply button;
  - the room composer explains Send and Discuss;
  - the new-persona form has hints and a neutral avatar;
  - the loading states show skeletons;
  - the workspace control opens Account details and isn't styled as a switcher;
  - a disabled Start research shows a hint naming what's missing;
  - `/` and the studio have the same tagline in their titles.

  Run axe on each page touched, at desktop and 360 px.

### Implementation for User Story 5

- [x] T044 [US5] Implement `lib/format.ts` so that T042 passes. Replace the hand-made plurals and raw timestamps listed in `audit.md`.
- [x] T045 [P] [US5] Add breadcrumbs for `/artifacts` and the research routes in `components/studio-topbar.tsx`.
- [x] T046 [P] [US5] Drop the duplicate bold name on owner messages in `components/chat/message-item.tsx`.
- [x] T047 [P] [US5] Fix the line-variant underline in `components/ui/tabs.tsx` so that only `data-active` draws it. Check it in `components/studio-editor.tsx`.
- [x] T048 [P] [US5] In `components/persona-studio.tsx`, separate the empty-state copy: no search results versus "No personas have updates".
- [x] T049 [P] [US5] Skip `changes` entries equal to the origin label in `components/persona-portability.tsx`.
- [x] T050 [P] [US5] Update the help text in `components/studio-shell.tsx`, and make the workspace control a single Account details entry in `components/studio-sidebar.tsx`.
- [x] T051 [P] [US5] Give sidebar persona rows a fixed height and a one-line ellipsis with `title` (`.persona-nav` in `app/globals.css`, on the tokens).
- [x] T052 [P] [US5] Put Research's Delete button in a fixed action column in `components/research/research-list.tsx`, and add the disabled hint in `components/research/start-run-form.tsx`.
- [x] T053 [P] [US5] Make Artifacts filters apply immediately and remove "Apply filters" in `components/artifacts/artifacts-list.tsx`, matching `components/runs-inbox.tsx`.
- [x] T054 [P] [US5] Add help text for Send and Discuss in `components/rooms/room-view.tsx`, and make the "View [persona] context" control's label clear in `components/chat/message-item.tsx`.
- [x] T055 [P] [US5] Add placeholders and hints to the new-persona form and a neutral placeholder avatar in `components/studio-editor.tsx` and `lib/personas.tsx`.
- [x] T056 [US5] Add a `Skeleton` component from the `skeleton` token in `components/ui/skeleton.tsx`. Use it in `app/(studio)/layout.tsx` and `components/persona-redirect.tsx`.
- [x] T057 [US5] Use one tagline (DESIGN.md Voice) in `app/layout.tsx` and `app/page.tsx`, and fix the lone-word wrap of the landing feature titles in `components/landing-page.tsx`. Confirm T043 passes, and mark the #194 rows in `audit.md` as fixed.

**PR5 notes (2026-11-26):**

- **Text helpers (T042, T044):** `lib/plural.ts` already existed from #191, so `lib/format.ts` re-exports it rather than adding a second plural rule. `formatDate` and `formatDateTime` replace the five copies of the runs date formatter and the memory panel's raw ISO dates. Two lists that are also rendered on the server (Artifacts, Past research) use `LocalTime` instead, which avoids a hydration mismatch. Research's list used to show "2026-11-25 14:05 UTC".
- **Breadcrumbs (T045):** `topbarTitle()` is unit-tested (`tests/unit/topbar-title.test.ts`): "Artifacts", "Artifacts / Artifact", "<persona> / Research" and "<persona> / Research / Research run".
- **Editor tabs (T047):** the tab line was already drawn only for `data-active`. The real cause was that each switch called `router.push`, a server round trip, so quick switches overlapped and the selected tab lagged behind the clicked one. Tabs now use `window.history.pushState`, which Next.js syncs with `useSearchParams`; Back still works. The e2e test also found that at 360px the centred tab list overflowed on both sides, so the Soul tab was off-screen and couldn't be scrolled to. The list now starts at the left on small screens.
- **Owner messages (T046):** "You" appears once, in the header. The avatar shows the owner's initials, hidden from assistive technology.
- **Workspace control (T050):** the sidebar's workspace block is now a label, not a button with a chevron. Account details, beside the owner's name, is the single entry.
- **New persona (T055):** in create mode the server picks the portrait and colour (US5-1), and the editor never saved the one it showed. So the form now shows a neutral placeholder (`Portrait neutral`) and says a portrait is chosen on save.
- **Start research hint (T052):** only wording. The button's enabling conditions and the consent text are unchanged (Q14).
- **T043 coverage:** `tests/e2e/polish.spec.ts` covers the library, the editor, chat, help and account, at desktop and 360px, with axe. Three checks sit in the specs that already reach those pages: research (the Delete column and the disabled hint), rooms (Send and Discuss help) and artifacts-browse (no Apply button).
- **Long persona names (R16):** with a long persona name in the e2e data, the Runs inbox scrolled sideways at 360px. Its persona filter grew to fit the longest option. Its label is now capped at the row's width, and selects have `max-width: 100%`.
- **R30 (small text):** reviewed and left as is. Raising the 8–10px rules to the `micro` token is a follow-up, because it changes layouts across the studio.

**Checkpoint**: PR5. The #194 bundle is done.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T058 [P] Document `DESIGN.md`, `pnpm design:tokens`, `design:check` and `design:audit` in `README.md` (a "Design" section) and `AGENTS.md` (the Commands table, plus the rule "change tokens in DESIGN.md, never in design-tokens.css").
- [x] T059 [P] Record quickstart P1–P14 results in `specs/015-design-polish/quickstart.md`, including the before-and-after screenshot comparison from T002.
- [x] T060 Run the full CI set locally with `AI_PROVIDER=mock`: format, typecheck, lint, `design:check`, unit, integration, workflow, build and e2e. Check `spec status`.
- [ ] T061 After the last PR merges and the owner confirms: record 015 as implemented on the roadmap (`/speckit-roadmap-write`), run `/speckit-roadmap-debrief`, close #192–#196 with links to their PRs, and lift the hold on 016.

---

## Dependencies & Execution Order

- **Setup (T001–T002)**, then **Foundational (T003–T012)**, which blocks every story.
- **US1 (T013–T020)** needs the foundation. **US2 (T021–T027)** needs US1 (the tokens exist).
- **US3, US4 and US5** need US2's audit for their work lists, but are independent of each other. They touch different files, apart from `components/chat/message-item.tsx` (T038, T046 and T054), so run those three in order: T038, then T046, then T054.
- **Polish** comes last. 016 resumes after US3 (roadmap hold).

## Parallel Examples

- **Foundational:** T003, T004 and T005 (tests) together, then T006, T007 and T008 together.
- **US1:** T013 and T014 together, before T015–T018.
- **US5:** T045–T055 are mostly separate files; run the [P] ones together after T042 and T043.

## Implementation Strategy

1. **MVP = US1.** DESIGN.md is the source, CI checks it, and nothing visible changes. Ship as PR1.
2. **US2** turns the review's examples into a measured list and brings the stylesheet onto the tokens (PR2).
3. **US3 → US4 → US5** as PR3–PR5, each independently testable. After US3, 016's demo can be built on the polished interface.
4. **Polish** (PR6), then T061 after the owner confirms.

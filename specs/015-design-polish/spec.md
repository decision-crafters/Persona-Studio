# Feature Specification: Design polish, with DESIGN.md as the design reference

**Feature Branch**: `spec/015-design-polish`
**Created**: 2026-11-25
**Status**: Draft
**Input**: Roadmap 015 (Design polish) and owner decision Q30 (2026-11-25): adopt a `DESIGN.md` following the google-labs-code design.md format as the single design reference, then fix the design-review findings against it. GitHub #195 (DESIGN.md), #196 (audit), #192 (one accent and one creation path), #193 (internal identifiers shown to users) and #194 (navigation and polish bundle).

## Context

A design review on 2026-11-21 found that the studio's look is consistent in spirit but not in practice:

- **Colours:** `app/globals.css` holds 192 hardcoded colour values (174 distinct) beside its named tokens. Persona accents replace the site's primary colour in the editor and chat.
- **Creation buttons:** three compete with each other.
- **Internal values:** model ids, environment-variable names and token counts are shown to the owner.
- **Smaller inconsistencies:** several in navigation, tabs and empty states.

The small bugs from the review are already fixed: #187 (#215), #189 (#237), #190 and #191. Showing the product on the landing page is split out: the hero screenshot shipped in #219, and the demo is spec 016, which waits for this spec so that its video shows the polished interface.

This is a standardisation pass, not a redesign. The first `DESIGN.md` writes down the current identity:

- dark olive-black surfaces;
- a pale-lime primary;
- Arial/Helvetica interface type and Georgia headings.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - One written design reference (Priority: P1)

The owner, or a contributor, opens `DESIGN.md` at the repository root.

- **Tokens:** it describes Persona Studio's look in the design.md format, with machine-readable tokens for colours, type, spacing, corner radii, motion and components.
- **Prose:** it explains when to use each token, the voice and content rules, and the do's and don'ts.
- **Single source:** the app's styles take their values from these tokens, so the document and the app can't drift apart.

**Why this priority**: every other fix in this spec is checked against it (Q30). Without it, the fixes would set new one-off values.

**Independent Test**: open `DESIGN.md` and run the design check. It passes:

- the sections are in the spec's order;
- every token reference resolves;
- every text and background pair meets 4.5:1;
- the app's style variables equal the tokens.

Change a token in `app/globals.css` alone, and the check fails.

**Acceptance Scenarios**:

1. **Given** the repository, **When** someone opens `DESIGN.md`, **Then** it has the format's sections in order (Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Motion, Voice & Content Strategy, Components, Do's and Don'ts), with tokens for colours, typography, spacing, rounded, motion and components.
2. **Given** the current app, **When** its colours, type, radii and motion are compared with the tokens, **Then** they match the live values (the look doesn't change in this story).
3. **Given** a style variable that differs from its token, **When** the design check runs in CI, **Then** it fails and names the token.
4. **Given** a text colour token used on a background token, **When** the check runs, **Then** any pair below 4.5:1 (3:1 for large text and non-text interface parts) fails.

---

### User Story 2 - An audit of where the code departs from the reference (Priority: P1)

Once `DESIGN.md` exists, the owner gets a findings list (#196). For each place where the code departs from the reference, it gives:

- the file or component;
- what differs;
- the token or rule it breaks;
- the fix it belongs to: US3, US4, US5, or "tokenise" for a stray value.

**Why this priority**: it turns the review's examples into a complete, checkable work list, so the fixes are measured rather than guessed.

**Independent Test**: the findings list exists in the spec folder. Every hardcoded colour in `app/globals.css` is either mapped to a token or listed as a finding, and every finding names a fix.

**Acceptance Scenarios**:

1. **Given** `DESIGN.md`, **When** the audit runs, **Then** every hardcoded colour, radius and duration in the styles is classified: equal to a token (replace it with the token), close to a token (merge), or a deliberate exception (documented in `DESIGN.md`).
2. **Given** the review issues #192–#194, **When** the audit is done, **Then** each of their items appears in the list with a file and a fix.

---

### User Story 3 - One accent and one way to create (Priority: P2)

In the library, editor and chat, primary actions and controls use the one primary accent.

- **Persona colours:** a persona's own colour still marks its identity (avatar ring, name, conversation header), but no longer recolours buttons, focus rings or sliders.
- **Creating a persona:** the library has one primary **New persona** button.
- **Quick create:** a secondary action whose label says what it does.
- **New room:** creates a room, or is renamed to say it opens the rooms list.

**Why this priority**: the review's most visible inconsistency (#192). It changes how the studio looks on every page.

**Independent Test**: open the library, a persona's editor and its chat with a persona whose colour differs from the primary. Primary buttons, focus rings and sliders have the same colour in all three. The persona's colour still shows on its identity marks. The library header has exactly one primary button.

**Acceptance Scenarios**:

1. **Given** a persona with a rose accent, **When** the owner opens its editor and chat, **Then** Save, Send and New conversation use the site's primary colour, and the persona's rose shows only on its identity marks.
2. **Given** the library, **When** it loads, **Then** "New persona" is the only primary action. Quick create is secondary, with a label or description saying what it creates. The room action's label matches what it does.
3. **Given** the extra named hues (sage, blue, rose, amber), **When** `DESIGN.md` is written, **Then** each is either assigned a documented role (for example, persona identity colours) or removed.

---

### User Story 4 - Friendly names instead of internal identifiers (Priority: P2)

The owner sees friendly names, and internal identifiers stay out of the main interface (#193):

- **Models:** a model shows as its display name ("DeepSeek V4.1 Flash"), not `ollama:deepseek-v4.1-flash`, and the casing matches everywhere.
- **Settings:** environment-variable names appear only in a details view.
- **Token counts:** sit behind a details disclosure on a reply instead of under every reply.
- **Knowledge sources:** show the original file name, not a storage name.
- **Research copy:** describes tools in plain words.

**Why this priority**: it is visible on every chat reply and in Settings, but changes no behaviour.

**Independent Test**: chat with a persona, open Settings, and add an uploaded file. No raw model id, environment-variable name, token count or storage filename is visible until the owner opens a details view.

**Acceptance Scenarios**:

1. **Given** a reply, **When** it is shown, **Then** the model appears under its display name, and the token counts appear only when the owner opens the reply's details.
2. **Given** a model with no known display name, **When** it is shown, **Then** a readable name derived from its id is used (for example "Gemma 4 31B" from `gemma4:31b`). The exact id is available in the details view.
3. **Given** Settings, **When** the owner reads it, **Then** environment-variable names appear only in a "Details for self-hosting" disclosure.
4. **Given** an uploaded file named `Quarterly plan.pdf`, **When** it appears as a source or in a citation, **Then** it shows as "Quarterly plan.pdf", not a storage or hash-like name.

---

### User Story 5 - Navigation, tabs and empty states that make sense (Priority: P3)

The smaller items in #194 are fixed in one pass, using shared components and the tokens:

- **Breadcrumbs:** correct for Artifacts and Research.
- **Chat:** one name per user message.
- **Editor tabs:** exactly one shows as selected.
- **Empty states:** match their cause (an empty filter is not a failed search).
- **Versions tab:** "Created" appears once.
- **Help:** current, so it no longer says rooms are coming later.
- **Sidebar persona rows:** truncate long names at a fixed height.
- **Research list:** its Delete button sits in a fixed column.
- **Filters:** one filtering pattern across lists (they apply immediately).
- **Room composer:** explains Send and Discuss.
- **New persona form:** has hints and a neutral starting avatar.
- **Loading:** shows skeletons instead of bare text.
- **Workspace control:** opens Account details once, without posing as a switcher.
- **Disabled Start research:** says why it's disabled.
- **Page titles:** use one tagline.

**Why this priority**: each item is small, but together they make the studio feel unfinished.

**Independent Test**: walk the list in the app. Each item behaves as described. The e2e suite covers the breadcrumb, the tabs, the empty states and the filters.

**Acceptance Scenarios**:

1. **Given** `/artifacts` or a research page, **When** it loads, **Then** the breadcrumb names that page, not "Not found".
2. **Given** the editor tabs, **When** the owner switches tabs several times, **Then** exactly one tab shows as selected.
3. **Given** the "With updates" filter and no personas with updates, **When** it is chosen, **Then** the empty state says "No personas have updates", not search copy.
4. **Given** the Artifacts and Runs filters, **When** the owner changes a filter, **Then** both lists update the same way, with no Apply button in one and not the other.
5. **Given** Start research is disabled, **When** the owner looks at it, **Then** a hint says what's missing (a question, a tool or a permission).

---

### Edge Cases

- **A persona colour close to the primary:** identity marks still show it, and a primary button next to them must still look like the primary. The `DESIGN.md` rules say how.
- **A persona colour with low contrast on the dark background:** identity marks that carry text use a token-checked foreground. A persona colour never colours body text.
- **A deliberate one-off colour** (for example, a chart or an illustration): documented as an exception in `DESIGN.md` and allowed by the check, instead of being forced into a token.
- **The design check run without the linter's network access:** it runs offline from the repository.
- **A model whose display name can't be derived** (an odd id): the readable fallback is the id without its provider prefix, never an empty label.
- **Reduced motion:** motion tokens apply only when the visitor hasn't asked for reduced motion, keeping the existing rule.

## Requirements _(mandatory)_

### Functional Requirements

**Design reference**

- **FR-001**: The repository MUST have a `DESIGN.md` at its root following the design.md format (`version: alpha`). Its sections MUST appear in the format's order. It MUST carry machine-readable tokens for `colors`, `typography`, `spacing`, `rounded`, `motion` and `components`.
- **FR-002**: The first version MUST record the current live identity, not a new one. The token values come from the live styles (#195 lists the starting values).
- **FR-003**: `DESIGN.md` MUST define one primary accent for primary actions and controls. It MUST give persona colours a separate, documented identity role, and say what each of the extra hues (sage, blue, rose, amber) is for, or drop it.
- **FR-004**: `DESIGN.md` MUST define the shared components once (buttons and their variants, inputs with non-browser validation, cards, tabs, badges, empty and loading states), with their states (hover, focus, active, disabled, invalid).
- **FR-005**: The Voice & Content Strategy section MUST cover:
  - terminology (persona, room, run, source, artifact);
  - plural forms (no "1 sources");
  - date and time formats (no raw ISO timestamps);
  - empty, loading and error copy;
  - one product tagline.
- **FR-006**: The app's style variables MUST take their values from the tokens, through one generated file that the global stylesheet imports, so a token change reaches the app in one place. The stylesheet MUST NOT redefine those variables.

**Checks**

- **FR-007**: An automated design check MUST run in CI and fail when:
  - a section is out of order or duplicated;
  - a token reference doesn't resolve;
  - a documented text and background pair is below WCAG AA (4.5:1 for text, 3:1 for large text and non-text interface parts);
  - a style variable differs from its token.
- **FR-008**: After this spec, colours in the global stylesheet MUST be token references, except documented exceptions. The check MUST fail on a new hardcoded colour that isn't a documented exception.

**Audit**

- **FR-009**: An audit (#196) MUST list every departure from `DESIGN.md` found in the styles and components, each with its file, its rule and its fix. It is recorded in the spec folder before the US3 to US5 fixes start.

**Fixes**

- **FR-010**: Persona colours MUST NOT replace the primary accent or the focus ring anywhere. They MAY colour identity marks only.
- **FR-011**: The library MUST show one primary creation action. Quick create and the rooms action MUST be labelled by what they do.
- **FR-012**: The main interface MUST show models by display name. Environment-variable names, raw model ids, token counts and storage filenames MUST appear only in an owner-opened details view.
- **FR-013**: Each #194 item MUST be fixed as listed in User Story 5.
- **FR-014**: The fixes MUST keep the e2e accessibility gate passing (no serious or critical axe violations) at desktop and 360 px.

### Key Entities

- **Design token**: a named value (colour, type style, spacing, radius, motion, component property) in `DESIGN.md`, referenced by the styles.
- **Documented exception**: a one-off value kept on purpose, listed in `DESIGN.md` with its reason.
- **Audit finding**: a file, the difference, the rule it breaks, and the fix it belongs to.
- **Display name**: the friendly name shown for a model, tool or source, with the internal id kept for a details view.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: `DESIGN.md` passes the design check: sections in order, references resolve, and every documented text pair is 4.5:1 or more.
- **SC-002**: Hardcoded colours in the global stylesheet drop from 192 to the documented exceptions only (target: 20 or fewer), and the check keeps it that way.
- **SC-003**: Across the library, editor and chat, primary buttons, focus rings and sliders use one colour for any persona colour (an e2e test with a contrasting persona).
- **SC-004**: No raw model id, environment-variable name, token count or storage filename is visible on the chat, Settings or knowledge pages until a details view is opened (e2e).
- **SC-005**: Every #194 item has a passing check, either e2e or a unit test of the shared component.
- **SC-006**: The look doesn't change in US1: screenshots of the library, editor, chat and Settings before and after wiring the tokens show no visible difference.
- **SC-007**: The e2e accessibility gate stays at zero serious or critical violations.

## Assumptions

- **No new identity:** colours, type, radii and motion stay as they are, apart from removing persona colours from primary actions (US3).
- **The check:** the format's official linter would be a new dependency, which needs the owner's approval. Until approved, the design check is a script in the repository that implements the FR-007 rules. If the linter is approved later, it can run alongside.
- **Display names:** the known models (the Ollama Cloud defaults, the benchmarked models) get a display-name table. Others use the derived readable name.
- **Persona identity marks:** the avatar ring, the name in the conversation header, and the persona chip in rooms.
- **Order:** US1 and US2 first, then US3, US4 and US5. 016 (landing demo) starts after US3, so its video shows one accent.

## Out of Scope

- a new visual identity, a light theme, or new fonts;
- per-persona theming beyond identity marks;
- new features;
- the landing demo itself (016);
- issues already fixed (#187, #189, #190, #191).

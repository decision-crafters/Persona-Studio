---
# Persona Studio design tokens (design.md format, version alpha).
# This front matter is the single source: `pnpm design:tokens` generates
# app/design-tokens.css from it, and `pnpm design:check` (CI) verifies it.
# Restricted YAML (015 research R3): nested maps with 2-space indentation, quoted or bare
# scalars, numbers and comments only. No lists, anchors, flow maps or block strings.
version: alpha
name: Persona Studio
description: Grounded AI personas on dark olive-black surfaces, with one pale-lime accent, Arial interface type and Georgia headings.
colors:
  surface:
    background: "#131515"
    card: "#1b1d1c"
    popover: "#222522"
    sidebar: "#101211"
    secondary: "#282b27"
  text:
    default: "#e9e9e4"
    muted: "#92958e"
    on-primary: "#222b18"
    danger: "#f0a8a0"
    # Sage text shades, for the reading surfaces (background and card).
    light: "#c3cbb7"
    soft: "#b0bba3"
    sage: "#a4ad98"
    quiet: "#939d85"
    subtle: "#848f79"
    accent: "#d0dfb6"
    warning: "#e6d3a3"
  primary: "#c6db9d"
  fill:
    # Quiet fills for chips, hover and selected states (not reading surfaces).
    raised: "#303729"
    strong: "#454c40"
    warm: "#454032"
    danger: "#2a1a18"
    # Olive-tinted fills, from darkest to lightest (cards, panels and selected rows).
    olive-deep: "#181d15"
    olive-dim: "#1d2319"
    olive: "#23291e"
    olive-soft: "#292f23"
    olive-raised: "#2e3825"
    olive-vivid: "#242c1d"
    olive-strong: "#465139"
  border:
    default: "#30332e"
    subtle: "#272a26"
    olive: "#394030"
    strong: "#46543b"
    accent: "#526244"
    accent-muted: "#626c51"
    warm: "#665d47"
    danger: "#6b3a36"
    focus: "{colors.primary}"
  danger: "#d78d87"
  overlay:
    # Translucent layers: shadows, the dialog scrim and highlights.
    shadow-sm: "#0005"
    shadow: "#0006"
    scrim: "#0008"
    shadow-lg: "#0009"
    selection: "#c6db9d44"
    highlight: "#ffffff0d"
    primary-tint: "#36462a66"
  identity-tint:
    # The soft gradient wash at the top of a persona card, by card colour.
    default: "#26302266"
    blue: "#27303966"
    stone: "#32322b66"
    rose: "#372b3366"
    amber: "#38302466"
  identity:
    # Persona identity colours: avatar rings, names, chips and card edges only.
    sage: "#b6c99d"
    blue: "#a0b9c7"
    rose: "#c0a3b0"
    amber: "#cab992"
    lime: "#b5cd91"
    sky: "#91bce6"
    pink: "#df9eba"
    honey: "#e0b477"
    teal: "#99d1c4"
    lavender: "#b9ace4"
    coral: "#e7a799"
    ice: "#a4c9e8"
    sand: "#d0c08b"
    lilac: "#c0b2dc"
    mint: "#94ceaf"
    tan: "#cfad91"
typography:
  body:
    fontFamily: Arial, Helvetica, sans-serif
    fontSize: 14px
    fontWeight: 400
  label:
    fontFamily: Arial, Helvetica, sans-serif
    fontSize: 12px
    fontWeight: 400
  caption:
    fontFamily: Arial, Helvetica, sans-serif
    fontSize: 11px
    fontWeight: 400
  micro:
    fontFamily: Arial, Helvetica, sans-serif
    fontSize: 10px
    fontWeight: 400
  heading-xl:
    fontFamily: Georgia, "Times New Roman", serif
    fontSize: 34px
    fontWeight: 400
    lineHeight: 1.25
  heading-md:
    fontFamily: Georgia, serif
    fontSize: 21px
    fontWeight: 400
  heading-sm:
    fontFamily: Georgia, serif
    fontSize: 18px
    fontWeight: 400
spacing:
  2xs: 4px
  xs: 6px
  sm: 8px
  md: 10px
  lg: 12px
  xl: 16px
  2xl: 18px
  3xl: 24px
  4xl: 32px
rounded:
  sm: 5px
  md: 7px
  lg: 9px
  xl: 12px
  xs: 3px
  2xl: 14px
motion:
  fast:
    duration: 180ms
    timingFunction: ease
  base:
    duration: 200ms
    timingFunction: ease
layout:
  # One content width for new screens. The live studio still has older page widths (#9).
  content: 1000px
  sidebar: 224px
  page-min: 360px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.text.on-primary}"
    rounded: "{rounded.lg}"
    typography: "{typography.body}"
  button-secondary:
    backgroundColor: "{colors.surface.secondary}"
    textColor: "{colors.text.default}"
    rounded: "{rounded.lg}"
  button-outline:
    textColor: "{colors.text.default}"
    borderColor: "{colors.border.default}"
    rounded: "{rounded.lg}"
  input:
    textColor: "{colors.text.default}"
    borderColor: "{colors.border.default}"
    rounded: "{rounded.lg}"
  input-invalid:
    textColor: "{colors.text.default}"
    borderColor: "{colors.danger}"
  card:
    backgroundColor: "{colors.surface.card}"
    textColor: "{colors.text.default}"
    borderColor: "{colors.border.default}"
    rounded: "{rounded.xl}"
  dialog:
    backgroundColor: "{colors.surface.popover}"
    textColor: "{colors.text.default}"
    rounded: "{rounded.xl}"
  tab:
    textColor: "{colors.text.muted}"
  tab-active:
    textColor: "{colors.text.default}"
    borderColor: "{colors.primary}"
  badge:
    backgroundColor: "{colors.surface.secondary}"
    textColor: "{colors.text.default}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  empty-state:
    backgroundColor: "{colors.surface.background}"
    textColor: "{colors.text.muted}"
  skeleton:
    backgroundColor: "{colors.surface.secondary}"
    rounded: "{rounded.md}"
  alert-danger:
    backgroundColor: "{colors.fill.danger}"
    textColor: "{colors.text.danger}"
    borderColor: "{colors.border.danger}"
    rounded: "{rounded.md}"
---

# Persona Studio design

This file is Persona Studio's design reference, in the [design.md format](https://github.com/google-labs-code/design.md). The tokens above are normative; the prose explains how to use them. The app's CSS variables are generated from the tokens (`pnpm design:tokens` writes `app/design-tokens.css`), and `pnpm design:check` runs in CI. Change a value here, never in the generated file.

## Overview

Persona Studio is a quiet, reading-first workspace for talking with grounded AI personas.

- **The look:** dark olive-black surfaces, a single pale-lime accent for actions and focus, Arial for the interface, and Georgia for headings.
- **This version records the live look:** it doesn't change it (spec 015, FR-002). Later changes start here and reach the app through the generated variables.

## Colors

- **Surfaces:** `background` is the page; `card` holds content blocks; `popover` holds dialogs and menus; `sidebar` is the navigation rail; `secondary` is for quiet fills such as secondary buttons, badges and skeletons.
- **Text:**
  - `default` is for reading;
  - `muted` is for supporting text, at 4.5:1 or more on every surface. The tightest pair is muted on `secondary`, at 4.72:1, so don't darken muted text or lighten `secondary` without re-checking;
  - `danger` is for error messages;
  - `on-primary` is the text colour for primary buttons. It's dark on purpose and is never used on the surfaces.
- **One primary accent:** `primary` (pale lime) is the only colour for primary actions, focus rings (`border.focus`), selected states and sliders, on every page.
- **Identity colours are not accents:** a persona's colour (`identity.*`) marks that persona only, on its avatar ring, name, chip in a room and card edge. It never recolours buttons, focus rings, sliders or body text. When a persona colour is close to the primary, its identity marks also get a 1px `border.default` outline.
- **Text shades:** `light`, `soft`, `sage`, `quiet` and `subtle` are the sage supporting shades, from brightest to dimmest. `accent` is lime-tinted emphasis and `warning` is amber notices. They're for the reading surfaces (`background` and `card`), where each reaches 4.5:1; on other fills, use `default` or `muted`.
- **Fills, not surfaces:** `fill.*` colours chips, hover and selected states. The olive fills (`olive-deep` to `olive-strong`) carry the studio's green tint on cards, panels and selected rows. Body text isn't guaranteed 4.5:1 on a fill, so pair a fill with a component that's checked, such as `alert-danger` on `fill.danger`.
- **Borders:** `default` and `subtle` are neutral; `olive`, `strong`, `accent` and `accent-muted` are tinted borders for cards and selected states; `warm` and `danger` are for notices and errors.
- **Overlays:** shadows (`shadow-sm` to `shadow-lg`), the dialog `scrim`, text `selection`, the portrait `highlight` and `primary-tint`. `identity-tint.*` is the soft wash at the top of a persona card.
- **Danger:** `danger` is for destructive actions and invalid fields; `fill.danger`, `border.danger` and `text.danger` make the error box.
- **Keep the tint:** when replacing a background with a token, keep its tint. An olive fill swapped for a grey is visible over a large area even when the colours are close.
- **Contrast:** body text tokens need 4.5:1 on every surface. `on-primary` needs 4.5:1 on `primary`. A component's text needs 4.5:1 on its background (3:1 for large text). The focus ring needs 3:1 on every surface. `pnpm design:check` enforces all of these.

### Exceptions

One-off colours kept on purpose, listed as ``- `#value` — reason``. Each reason names the intended use. The check and the audit currently allow a documented colour value in any scanned file, not only in that use. Binding each waiver to its use is a follow-up. Each is a decoration or a single use that no token role fits; the audit (spec 015, US2) chose them.

- `#b0c891` — the status dot's lime fill, brighter than the primary so it reads at 8px
- `#b9cba2` — the studio note's button text, a lighter sage on the note's own tint
- `#51584c` — the breadcrumb separator glyph, decorative and hidden from assistive technology
- `#dae3cd` — the selected library tab's text; spec 015 US5 revisits the tabs
- `#34412b55` — the evolution badge's lime wash
- `#c7acbc` — the rose evolution badge's text, an identity tint
- `#55434e` — the rose evolution badge's border, an identity tint
- `#48303f44` — the rose evolution badge's wash, an identity tint
- `#989f90` — the Notion icon's outline, matching Notion's mark
- `#10130e1c` — the faint shade behind persona card footers
- `#191d1655` — the dashed "create a persona" row's faint wash
- `#c6d5b1` — the "create a persona" row's emphasised text
- `#a6b68f` — the room symbol glyph
- `#1a1e17` — the room card's background, and the gap ring between overlapping avatars that matches it
- `#a4b590` — the room mode pill's sage fill
- `#7b8e67` — the timeline dot's olive fill

## Typography

- **Interface text:** Arial, at `body` 14px for reading, `label` 12px for controls and metadata, `caption` 11px for secondary details, and `micro` 10px for kickers and counters. The audit reviews text below 11px for readability.
- **Headings:** Georgia at weight 400, at `heading-xl` 34px for page titles, `heading-md` 21px for card and section headings, and `heading-sm` 18px for navigation labels.
- **Scale only:** new work uses these seven sizes and no others. Tailwind defaults such as `text-sm`, `text-lg` and `text-5xl` are not the token scale.
- **Numbers:** tabular figures for counts and times in lists.
- **Live studio type:** many current stylesheet rules still sit below or between the tokens (#8). Those stay until a dedicated type pass.

## Layout

- **Spacing:** the scale `2xs` 4px to `4xl` 32px records the steps in use. New work uses the scale; the audit maps stray values onto it.
- **Content width:** new screens use one content width, `layout.content` (1000px). Page shells centre that column. A narrower reading measure inside the column is fine when it still sits in the same shell. Dialogs, tooltips and chat bubbles keep their own component widths.
- **Structure:** the sidebar is `layout.sidebar` (224px) wide and fixed; content sits to its right.
- **Smallest width:** every page must work at `layout.page-min` (360px) with no sideways scrolling.
- **Live studio widths:** the current library, Settings, Artifacts and Runs pages still use older widths (#9). Those stay until a dedicated layout pass; they are not a licence for new screens to pick another `max-width`.

## Elevation & Depth

- **Depth comes from surfaces and borders, not shadows:** `card` and `popover` sit on `background` with a 1px `border.default`.
- **Dialogs:** they use `popover` with a dimmed backdrop.

## Shapes

Corner radii are `sm` 5px (badges, small controls), `md` 7px (inputs and skeletons), `lg` 9px (buttons and persona cards) and `xl` 12px (cards and dialogs).

## Motion

- **Durations:** `fast` (180ms) for button colour changes; `base` (200ms) for card hover.
- **Reduced motion:** when `prefers-reduced-motion` is set, animations and transitions are removed. This is a CSS rule, not a token.

## Voice & Content Strategy

- **Terms:** persona, room, run, source, artifact, memory, tool. Say "persona", not "agent" or "bot".
- **Plurals:** always use the correct form ("1 source", "2 sources"), through a shared helper.
- **Dates and times:** shown in the reader's local time, in words or a short date ("Today, 14:05", "3 Nov"). Never show a raw ISO timestamp.
- **Internal values stay out of the main interface:** model ids, environment-variable names, token counts and storage file names appear only in an owner-opened Details view. Models show by display name.
- **Empty states:** say why something is empty and what to do next. Search copy is only for a search that found nothing.
- **Loading:** use skeletons in the shape of the content, not bare "Loading…" text.
- **Errors:** say what happened and what to do, in plain words, with no codes in the main text.
- **Tagline:** one tagline, "Grounded conversations with AI personas.", everywhere it appears.

## Components

| Component                               | Use                             | States                                                                                                                                                 |
| --------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `button-primary`                        | The one main action in a view   | hover lightens, focus shows the `border.focus` ring, disabled is 50% opacity with no hover                                                             |
| `button-secondary` and `button-outline` | Other actions                   | as primary                                                                                                                                             |
| `input`                                 | Text entry                      | focus ring; `input-invalid` shows a `danger` border with the message under the field, linked by `aria-describedby`, never the browser's default pop-up |
| `card`                                  | A block of related content      | hover may lift the border to `primary` on clickable cards                                                                                              |
| `dialog`                                | Focused tasks and confirmations | traps focus and closes with Escape                                                                                                                     |
| `tab` and `tab-active`                  | Switching views                 | exactly one tab shows as selected                                                                                                                      |
| `badge`                                 | Short status labels             | none                                                                                                                                                   |
| `empty-state`                           | An empty list or result         | explains and offers the next step                                                                                                                      |
| `skeleton`                              | Loading placeholders            | none (static when reduced motion is set)                                                                                                               |

## Permission words

These are the only user-facing words for a tool permission or a paused tool. Read and Can change data are kind labels only. They are never selectable settings.

| Word                | Meaning                                                                          | Replaces                                                  |
| ------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Off                 | The persona can't use this tool.                                                 | Disabled                                                  |
| Asks first          | Every call shows an approval card first.                                         | Needs approval, Ask every time, Card                      |
| Runs without a card | A read tool the owner allowed runs with no card.                                 | Read-only auto, No card needed, Read tools without a card |
| Paused              | The tool changed since it was approved. Turn it on again to use the new version. | The paused-tool state                                     |

A room or a schedule still says Needs review when a confirmed list no longer applies. That state also covers a tool that is no longer a read tool, a tool that is Off, a disabled server, and a review that has not passed. It is not only a changed definition, so it stays Needs review.

`pnpm design:check` and `pnpm design:audit` fail if a replaced word appears as user-facing text in `app/` or `components/`.

## Do's and Don'ts

- **Do** use the `primary` colour for the single main action in a view.
- **Do** keep persona colours to identity marks.
- **Do** check contrast with `pnpm design:check` before merging a colour change.
- **Do** show validation messages under the field, in the site's style.
- **Do** take colour, type size, spacing, radius and content width from the tokens.
- **Don't** hardcode a colour in CSS; add or reuse a token, or document an exception.
- **Don't** edit `app/design-tokens.css`; change this file and run `pnpm design:tokens`.
- **Don't** show internal ids, environment-variable names or token counts outside a Details view.
- **Don't** use more than one primary button in a header.
- **Don't** introduce a second page content width on a new screen.

## Mockup and new-screen checks

The live app still carries older type sizes, spacing and page widths (#8, #9). Applying the full token scale to every existing file would fail CI without a studio-wide restyle, which is out of scope for a mockup. The gates therefore tighten in two layers:

- **Whole repo:** `pnpm design:check` fails on a hardcoded colour in `app/globals.css`, in `components/**/*.tsx`, and in mockup files, unless the colour is a documented exception. `pnpm design:audit` exits 1 when it finds a hardcoded colour, radius or duration that is not a documented exception.
- **Mockup and new screens** (`app/mockup/`, `components/mockup/`): `pnpm design:check` also fails on a literal type size, a spacing value outside the token scale, a radius that is not a token (circles may use `50%`), a page `max-width` other than `layout.content`, and Tailwind type, spacing or `max-w-*` utilities that are not token references.
- **Follow the live product:** mockup studio screens reuse the original studio shell, chat, editor and Runs classes from `app/globals.css`. They do not invent a second visual system. The public mockup landing reuses the existing landing components.

### Mockup known gaps

The mockup proves the shell, the tokens and the quick-create door. It does not yet draw the product's hardest surfaces:

- The live editor has seven tabs: Soul, Knowledge, Memory, Tools, Schedules, Boundaries and Versions. The mockup editor has four steps, and Guide is not a live tab. The mockup editor also has no danger zone.
- The mockup fixtures are one persona and three runs. The persona library and the sidebar have no search.
- The live Tools tab connects MCP servers. Each tool starts off, and the owner sets it to Asks first or Off. Automatic is not offered. The mockup draws that server list, with plainer tool labels than the live tab. A long server such as Notion is grouped into Read and Can change data, with a search. The live tab lists every tool as its own row, with no search, still says write tools stay off until the security review, and still shows raw tool ids such as `lookup_note`.
- The live create form chooses a chat model, defaulting to the workspace model. The mockup omits that picker. The YouTube field is a labelled fixture, not a fetch.
- The mockup does not draw the approval card.

### Live follow-ups

These stay outside this mockup. They are named so the PR is not read as the fix:

- The Runs sidebar can say a run is waiting while the Needs you page is empty.
- Settings lists every persona in one flat table, with the same links on each row.
- The room member picker is a flat checkbox list, with no search, and most boxes disabled at the member cap.
- The editor tab bar can overflow into scroll arrows.
- Some panels stay on "Loading…" instead of a skeleton.
- Chat replies repeat their action buttons and grounding badge on every message.
- Older live type sizes and page widths stay until the dedicated passes in #8 and #9.

Components in `components/ui/` keep their existing internals. New screens use those components and do not restyle them with one-off values.

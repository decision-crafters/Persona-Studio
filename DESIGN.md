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
  primary: "#c6db9d"
  border:
    default: "#30332e"
    subtle: "#272a26"
    focus: "{colors.primary}"
  danger: "#d78d87"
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
motion:
  fast:
    duration: 180ms
    timingFunction: ease
  base:
    duration: 200ms
    timingFunction: ease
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
- **Danger:** `danger` is for destructive actions and invalid fields.
- **Contrast:** body text tokens need 4.5:1 on every surface. `on-primary` needs 4.5:1 on `primary`. A component's text needs 4.5:1 on its background (3:1 for large text). The focus ring needs 3:1 on every surface. `pnpm design:check` enforces all of these.

### Exceptions

One-off colours kept on purpose are listed here as ``- `#value` — reason``, and the check allows only these. None are listed yet: the audit (spec 015, US2) decides them.

## Typography

- **Interface text:** Arial, at `body` 14px for reading, `label` 12px for controls and metadata, `caption` 11px for secondary details, and `micro` 10px for kickers and counters. The audit reviews text below 11px for readability.
- **Headings:** Georgia at weight 400, at `heading-xl` 34px for page titles, `heading-md` 21px for card and section headings, and `heading-sm` 18px for navigation labels.
- **Numbers:** tabular figures for counts and times in lists.

## Layout

- **Spacing:** the scale `2xs` 4px to `4xl` 32px records the steps in use. New work uses the scale; the audit maps stray values onto it.
- **Structure:** the sidebar is 224px wide and fixed; content sits to its right.
- **Smallest width:** every page must work at 360px with no sideways scrolling.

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

## Do's and Don'ts

- **Do** use the `primary` colour for the single main action in a view.
- **Do** keep persona colours to identity marks.
- **Do** check contrast with `pnpm design:check` before merging a colour change.
- **Do** show validation messages under the field, in the site's style.
- **Don't** hardcode a colour in CSS; add or reuse a token, or document an exception.
- **Don't** edit `app/design-tokens.css`; change this file and run `pnpm design:tokens`.
- **Don't** show internal ids, environment-variable names or token counts outside a Details view.
- **Don't** use more than one primary button in a header.

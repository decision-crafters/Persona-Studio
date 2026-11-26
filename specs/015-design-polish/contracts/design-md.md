# Contract: DESIGN.md

## File

- **Location:** the repository root.
- **Format:** the google-labs-code design.md format, `version: alpha`.
- **YAML subset (R3):**
  - maps only, with 2-space indentation;
  - scalars (quoted or bare strings, numbers);
  - `#` comments.

  There are no lists, anchors or multi-line strings; the format's own examples fit this subset.

## Front matter outline

```yaml
---
version: alpha
name: Persona Studio
description: Grounded AI personas. Dark olive-black surfaces, one pale-lime accent, Georgia headings.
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
    sage: "#b6c99d"
    blue: "#a0b9c7"
    rose: "#c0a3b0"
    amber: "#cab992"
typography:
  body: { … }      # written as nested maps in the file (no flow maps)
  heading-xl: …    # Georgia 400, 34px
  heading-md: …    # Georgia, 21px
  heading-sm: …    # Georgia, 18px
rounded:
  sm: 5px
  md: 7px
  lg: 9px
  xl: 12px
spacing: …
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
    rounded: "{rounded.md}"
  …
---
```

The `{ … }` above is only shorthand in this contract; the file itself uses nested block maps. Values are the live values from `app/globals.css` (#195). Where the live CSS has no single value for a token, the audit decides it, and the decision is recorded.

## Sections (in order, `##` headings)

1. **Overview:** the identity in a paragraph, and that this is a record of the current look.
2. **Colors:** roles; the primary-versus-identity rule (FR-003, FR-010); the contrast rules; `### Exceptions`.
3. **Typography:** the styles and where each is used.
4. **Layout:** spacing, the sidebar width, breakpoints (360 px is the minimum).
5. **Elevation & Depth:** borders over shadows; the popover surface.
6. **Shapes:** radii by component.
7. **Motion:** the durations, and reduced motion.
8. **Voice & Content Strategy:**
   - terminology;
   - plurals;
   - dates;
   - empty, loading and error copy;
   - the tagline;
   - no internal ids in the main interface.
9. **Components:** buttons, inputs and validation, cards, tabs, badges, empty states, skeletons, and their states.
10. **Do's and Don'ts.**

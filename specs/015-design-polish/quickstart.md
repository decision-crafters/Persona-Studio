# Quickstart: validating design polish

**Setup:**

- **Prerequisites:** `pnpm install`, then `pnpm dev`, or the e2e build with `AI_PROVIDER=mock`.
- **Data:** synthetic personas only.
- **Contracts:** [design-md.md](./contracts/design-md.md), [commands.md](./contracts/commands.md), [ui-changes.md](./contracts/ui-changes.md).

| #   | Scenario                  | Steps                                                                                        | Expected                                                                                                        |
| --- | ------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| P1  | Reference exists (SC-001) | Open `DESIGN.md`; run `pnpm design:check`                                                    | Ten sections in order; tokens for colours, type, spacing, rounded, motion, components; check passes             |
| P2  | Single source (FR-006)    | Change `--primary` in `app/design-tokens.css` by hand; run the check                         | `generated` fails; `pnpm design:tokens` restores it                                                             |
| P3  | No visual change (SC-006) | Screenshot library, editor, chat, Settings before and after PR1; run `design-tokens.spec.ts` | No visible difference; computed styles equal the tokens                                                         |
| P4  | Contrast (FR-007)         | Set `colors.text.muted` to `#555555` in a scratch copy; run the check                        | `contrast` fails naming the pair and ratio                                                                      |
| P5  | References                | Point a component at `{colors.nope}`                                                         | `references` fails with the line                                                                                |
| P6  | Audit (FR-009, SC-002)    | `pnpm design:audit`                                                                          | `audit.md` lists every hardcoded value; after PR2, `globals.css` has ≤ 20 hex values, all documented exceptions |
| P7  | No new hex                | Add `color: #123456` to `globals.css`; run the check                                         | `hardcoded` fails                                                                                               |
| P8  | One accent (SC-003)       | Persona with a rose colour; open library, editor, chat                                       | Save, Send, New conversation, sliders and focus rings use the primary colour; rose only on identity marks       |
| P9  | Creation path             | Open the library                                                                             | One primary button, "New persona"; "Quick create" secondary with its description; "Rooms" opens the list        |
| P10 | Friendly names (SC-004)   | Chat; read the footer, a reply, the model picker                                             | Display names only; ids and token counts only in Details                                                        |
| P11 | Settings details          | Open Settings                                                                                | No env-var names until "Details for self-hosting" is opened                                                     |
| P12 | Original filename         | Upload `Quarterly plan.pdf` (synthetic)                                                      | Source and citations show "Quarterly plan.pdf"                                                                  |
| P13 | #194 bundle (SC-005)      | Walk the R10 list                                                                            | Each item as described; `polish.spec.ts` passes                                                                 |
| P14 | Accessibility (SC-007)    | Full e2e suite                                                                               | Zero serious or critical axe violations at desktop and 360 px                                                   |

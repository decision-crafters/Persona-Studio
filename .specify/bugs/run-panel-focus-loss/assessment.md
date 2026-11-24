# Bug Assessment: Keyboard focus falls to the page body after Stop and after starting a run

- **Slug**: run-panel-focus-loss
- **Created**: 2026-11-24
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/205 (github.com, allowlisted)
- **Verdict**: valid
- **Severity**: medium. It fails WCAG 2.4.3 (Focus Order) for keyboard users. It doesn't block anyone, and axe doesn't catch it.

## Report (summarized)

This came from 003 V12, a keyboard-only pass.
- After **Stop**, focus lands on the body every time.
- After **Start the run**, the dialog closes and focus lands on the body in 2 out of 3 passes.
- Escape works correctly.

## Symptom

**Observed:** the Stop button and the Start a run trigger are removed or replaced when the run state changes, so focus falls to `<body>`. **Expected:** focus moves to a predictable control in the run panel.

## Reproduction

1. Using only the keyboard, start a run from the dialog. Focus is often on the body afterwards.
2. Tab to **Stop** and press Space. Focus is on the body.

## Suspected Code Paths

- `components/rooms/run-panel.tsx:101–113`, `start()`: it calls `setOpen(false)` and then `router.refresh()`. The dialog returns focus to its trigger (**Start a run**), but the refresh then replaces that branch with the active-run branch, which has no Start button. The result depends on timing, hence 2 out of 3.
- `components/rooms/run-panel.tsx:~185–193`: the **Stop** button. Once the run stops, the active branch is replaced by the idle branch, so the focused element is removed.

## Root Cause Hypothesis

Confidence: **high**. Conditional rendering removes the focused control, and nothing moves focus afterwards.

## Proposed Remediation

**Preferred:**
- Give the run panel's status heading or status paragraph a ref with `tabIndex={-1}`.
- After a start succeeds, close the dialog with `onCloseAutoFocus={e => e.preventDefault()}` and focus the status region, which announces "Working on…". After **Stop**, focus the status region as well. Once the run has ended, its summary sentence is there.
- Do this in an effect keyed on the run's state change. A flag set by the action handler records that focus should move, so polling refreshes don't steal focus.

**Files likely to change:** `components/rooms/run-panel.tsx`, and possibly `components/ui/dialog.tsx` if `onCloseAutoFocus` isn't passed through.

**Tests to add or update:**
- `tests/e2e/room-runs.spec.ts`, keyboard-only: start with Enter and expect `document.activeElement` inside the run panel, not the body. Then do the same after Stop.

## Risks & Considerations

- Don't move focus on the 3-second refreshes, only after the owner's own action.
- The status region should be a live region (`role="status"`), so it isn't read twice.

## Open Questions

- None.

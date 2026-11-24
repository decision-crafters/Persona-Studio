# Bug Fix: Keyboard focus falls to the page body after Stop and after starting a run

- **Slug**: run-panel-focus-loss
- **Fixed**: 2026-11-24
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The run panel's "Room run" heading can now take focus from code (`tabIndex={-1}`). After a successful **Start the run**, the dialog sends focus there through Base UI's `finalFocus`. On **Stop**, focus moves there before the button is disabled and removed. Escape and Cancel still return focus to **Start a run**.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `components/rooms/run-panel.tsx` | modified | Heading ref with `tabIndex={-1}`; a `started` flag; `finalFocus` on `DialogContent`; Stop focuses the heading. |
| `tests/e2e/room-runs.spec.ts` | updated test | The heading is focused after a start and after Stop. |

## Local Verification

- `pnpm typecheck` and eslint on the changed files pass. The e2e test runs in CI.

## Deviations from Assessment

- Focus goes to the panel heading, not a status paragraph. The heading is always rendered, so it survives the refresh that swaps the active and idle views. The status line stays a polite live region, so it isn't announced twice.
- No change to `components/ui/dialog.tsx` was needed, because `DialogContent` already passes `finalFocus` through.

## Follow-ups

- Rerun quickstart V12 (keyboard only) by hand.

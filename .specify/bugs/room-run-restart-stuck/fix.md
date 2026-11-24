# Bug Fix: Room run stays stuck after a server restart mid-run

- **Slug**: room-run-restart-stuck
- **Fixed**: 2026-11-24
- **Assessment**: ./assessment.md
- **Status**: applied (a manual V11 rerun is still needed)

## Summary

The workflow World is now started at boot, so a restart re-queues active runs. A member turn cut off by the restart gets one retry, which reaches `memberTurn` and counts the claimed slot as failed instead of failing the run. A slot cut off this way no longer holds up the later turns in its round.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `instrumentation.ts` | added | Next.js `register()`. On the Node runtime it calls `startWorkflowWorld`. |
| `lib/server/workflow/boot.ts` | added | Calls `getWorld().start?.()`. Skips the edge runtime and Worlds without `start`, and logs a failure instead of throwing. |
| `lib/server/rooms/runs/workflow-steps.ts` | modified | `memberTurnDurable.maxRetries` changed from 0 to 1. |
| `lib/server/rooms/turn.ts` | modified | For a run's own turns, a claimed slot with no stored reply counts as finished when deciding whether a later slot is ready. |
| `docs/deploy.md` | modified | Durable runs: restarts and boot recovery. |
| `tests/unit/workflow-boot.test.ts` | added test | start, no start, edge, failure. |
| `tests/integration/room-run-steps.test.ts` | added test | Covers a turn cut off by a restart. |

## Tests Added or Updated

- `tests/unit/workflow-boot.test.ts`: starts the World, does nothing when it has no `start`, never loads it on edge, logs a failed start.
- `tests/integration/room-run-steps.test.ts`, "a turn cut off by a restart is retried as failed, not run twice (#202)":
  - a claimed slot with no reply gives `failed`, and no reply is written;
  - the later slots still run;
  - the round finishes with `allFailed: false`.

## Local Verification

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`: pass.
- `pnpm test:unit` 435 passed, `pnpm test:integration` 747 passed, `pnpm test:workflow` 22 passed.
- `pnpm build`: compiles, including both workflows, then stops at the Next.js security-advisory check on this machine. That check is about the installed version, not this change, and the upgrade needs the owner's approval.
- Manual: **not done yet.** Quickstart V11 (kill `pnpm dev` mid-run and restart) has to be rerun.

## Deviations from Assessment

- **Scope expanded to `lib/server/rooms/turn.ts`.** The new integration test showed that a slot cut off by a restart blocked every later slot in its round: in-turn rounds, and slots after a facilitator's opening, wait for earlier slots to be finished. Without this change, recovery would have failed the rest of the round. It applies only to `runTurn` calls (the engine's own, one at a time), so live room turns are unchanged.

## Follow-ups

- Rerun quickstart V11 by hand on a local dev server, and V6/V12 once #203 and #205 are fixed.
- A plain-Node restart check in CI, as in the 007 spike harness. `@workflow/vitest` turns recovery off, so it can't simulate a real restart.
- Optional: show a run with no progress for longer than its lease as "Not responding".

# Bug Assessment: Room run stays stuck after a server restart mid-run

- **Slug**: room-run-restart-stuck
- **Created**: 2026-11-24
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/202 (host github.com, allowlisted; read with `gh issue view`)
- **Verdict**: valid
- **Severity**: high. It blocks 003 from being marked verified. It affects local and self-hosted (Postgres World) runs; the Vercel World is untested.

## Report (summarized)

This came from 003 quickstart V11 on `main` d617f72. The tester killed `pnpm dev` during round 2 of a 6-round run and restarted it. The run panel then showed "Round 2 of 6" indefinitely, in 2 out of 2 attempts.
- In `.workflow-data`, the last step (the second member's round-2 turn) was still `running`, and no event was written after the restart.
- In the database, that member's round-2 reply was missing and there were no duplicates.
- **Stop** still ended the run.

## Symptom

**Observed:** after a restart, a room run that was mid-turn never moves again. **Expected:** it resumes and finishes, with no duplicate turn.

## Reproduction

1. Start a 6-round room run with `pnpm dev`, the Local World and PGlite.
2. During round 2, after one member has replied, press Ctrl+C.
3. Run `pnpm dev` again and reopen the room. The run stays at round 2.

## Suspected Code Paths

- **No `instrumentation.ts` at the repo root**, so nothing calls `getWorld().start()` at boot. The Local World keeps its queue in memory: it re-enqueues active runs and releases orphaned steps only in `start()`. This is in `@workflow/world-local` `dist/index.d.ts`, and in the `workflow` docs `worlds/local.mdx` and `worlds/postgres.mdx` ("Create an `instrumentation.ts` … `await world.start?.()`").
- **`specs/007-research-runs/spike.md:117` and `:234`:** the spike's restart check (Check 4) passed only because its harness started recovery itself. The note "Needs `world.start()` at server boot (`instrumentation.ts`)" was never acted on.
- **`lib/server/rooms/runs/workflow-steps.ts:31`:** `memberTurnDurable.maxRetries = 0`. Per `worlds/local.mdx`, recovery "hands back to the queue any step that was running inline when the previous process exited", and "the interrupted attempt counts toward its retries". So a step with `maxRetries: 0` that was interrupted mid-body fails on restart with "exceeded max retries" instead of running again.
- **`lib/server/rooms/runs/steps.ts` `memberTurn` (around line 211–233):** it is already safe to repeat. A replay returns the stored reply, and a slot claimed with no stored reply returns `{ status: "failed" }`. So a single retry is safe, and the comment at `workflow-steps.ts:29–30` describes exactly that retry.
- **Research runs (007)** use the same engine, so they are probably affected the same way.

## Root Cause Hypothesis

Confidence: **high**. Without `world.start()` at boot, the restarted process never re-enqueues the active run. The killed process's in-memory delivery is lost, so the run waits forever. Adding the boot call alone would most likely turn "stuck" into "run failed". The interrupted `memberTurnDurable` has no retries left, and the room-run status in the database would stay `running` unless a workflow failure is mapped back to the run.

## Proposed Remediation

**Preferred:**
1. Add `instrumentation.ts` with `register()`. When `NEXT_RUNTIME !== "edge"`, it calls `(await (await import("workflow/runtime")).getWorld()).start?.()`. This is what the workflow docs show, and it covers the Local World and `@workflow/world-postgres`. On Vercel the managed World has no `start`, so the call does nothing.
2. Set `memberTurnDurable.maxRetries = 1`, keeping the comment. On recovery the retry finds the claimed slot and counts it as failed, or returns the stored reply. Nothing runs twice. If a turn fails, its round ends with whatever replies it already has, following the existing failed-turn rules.
3. Check the same settings for the research-run steps (007).
4. Optionally: if a run has been `running` with no new round or turn for longer than its lease, show it as "Not responding" with Stop available (the issue's optional acceptance item).

**Alternatives:**
- Keep `maxRetries = 0`, and catch the step failure in `takeTurn` as a failed turn. This changes the workflow body, so replay behaviour has to be checked.

**Files likely to change:**
- `instrumentation.ts` (new)
- `lib/server/rooms/runs/workflow-steps.ts`
- possibly the 007 research workflow steps
- `docs/deploy.md` (Durable runs: say that boot recovery happens in `instrumentation.ts`)

**Tests to add or update:**
- A plain-Node restart check, as in the spike (`scripts/restart.sh` plus a driver). Start a room run on the mock model, SIGKILL the process mid-turn, then start the World again and expect the run to finish with no duplicate reply. `@workflow/vitest` turns recovery off, so it can't cover this (spike Check 4).
- A unit test that `instrumentation.ts` calls `start` when it exists and not on edge.
- A workflow test that a retried `memberTurnDurable` on a claimed slot gives a failed turn, not a duplicate.

## Risks & Considerations

- **Two processes on one data dir:** `worlds/local.mdx` warns that recovery assumes nothing else runs workflows on the same data dir, and some dev servers reload into a new worker. A step could then run twice. `memberTurn`'s claim guard covers the model call, but this should be checked with Next dev's HMR.
- **Postgres World:** this needs `start()` at boot as well, and `docs/deploy.md` (Self-hosting) should say so.
- **Vercel:** the managed World recovers on its own. The production behaviour after a crash was not tested.
- **Not Q14:** this doesn't change approval, memory or tool permissions.

## Open Questions

- [NEEDS CLARIFICATION: Should a run that recovers with a failed turn finish the round, or end with "every turn in a round failed"? This follows the existing rules, which the fix should confirm.]

# Bug Fix: Outcome draft fails silently on JSON-mode providers that need "json" in the prompt

- **Slug**: outcome-draft-json-mode
- **Fixed**: 2026-11-24
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The drafter's instructions now ask for a JSON object, which satisfies providers whose JSON mode needs the word in the messages. A failed draft is logged, redacted and without room content. A run whose draft fails records it and says so in the run panel and in Past runs.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `lib/server/rooms/outcomes.ts` | modified | One instruction line ("Reply with a single JSON object…"); `logError("room-outcome", …)` with the room id only. |
| `lib/server/db/schema.ts`, `drizzle/0021_room_run_draft_failed.sql` | added column | `room_runs.outcome_draft_failed boolean NOT NULL DEFAULT false`. |
| `lib/server/repos/room-runs.ts` | added | `setRoomRunDraftFailed`, only while the run has no outcome. |
| `lib/server/rooms/runs/steps.ts` | modified | `draftRunOutcome` records the failure. |
| `lib/server/rooms/runs/service.ts` | modified | `RoomRunDTO.outcomeDraftFailed`. |
| `components/rooms/run-panel.tsx` | modified | "Its outcome draft failed: use Draft outcome to try again." and, in Past runs, "The outcome draft failed". |
| `lib/server/ai/mock-model.ts` | modified | Tests only: a drafter named with `MOCK_FAIL_DRAFT` gets a model error. |

## Tests Added or Updated

- `tests/integration/rooms-outcomes.test.ts`:
  - drafting works on a provider that refuses JSON mode without "json". This fails without the instruction line and passes with it.
  - a failed draft is logged once, with the error and without room text.
- `tests/integration/room-run-edges.test.ts`: a run whose draft fails returns no outcome, logs the error, and its run record shows `outcomeDraftFailed: true`.

## Local Verification

- Format, lint and typecheck pass. `pnpm test:unit`: 431 passed.
- The changed integration files pass (17).
- `pnpm test:integration`: 749 passed on a rerun. The first run timed out in two unrelated files (Drive proposals, research reader), which pass on their own. `pnpm test:workflow`: 22 passed.

## Deviations from Assessment

- The assessment suggested offering a retry. Instead the run panel points to the room's existing **Draft outcome** control, so no new action is needed.
- The gpt-oss `reasoning_content` tool-turn failure is out of scope. It needs its own issue.

## Follow-ups

- File an issue for the reasoning-model tool-turn failure.

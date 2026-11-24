# Bug Assessment: Outcome draft fails silently on JSON-mode providers that need "json" in the prompt

- **Slug**: outcome-draft-json-mode
- **Created**: 2026-11-24
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/204 (github.com, allowlisted)
- **Verdict**: valid. It reproduces with the provider error the issue quotes, and the silent catch is visible in the code.
- **Severity**: medium. With such a provider, every outcome draft fails, for the manual button (002) and for room runs (003). Nothing is logged and runs show no failure.

## Report (summarized)

On an OpenAI-compatible provider whose `json_object` mode requires the word "json" in the messages, `Output.object` falls back to that mode, and the provider returns: `'messages' must contain the word 'json' in some form…`. `draftOutcome` catches the error without logging it. A run ends normally with no draft and no sign that the draft failed. The manual button shows a generic retry message.

There is also a related report: reasoning models (gpt-oss) fail tool turns with `reasoning_content is unsupported`. That should be a separate issue.

## Symptom

**Observed:** drafting fails on these providers, and the failure is invisible. **Expected:** the draft works, or fails in a way the owner can see.

## Reproduction

1. Set a default model from an OpenAI-compatible provider whose JSON mode needs "json" in the messages. The provider can be named only in the private test notes.
2. Press **Draft outcome**, or run a 2-round room run.

## Suspected Code Paths

- `lib/server/rooms/outcomes.ts:158–165`: the drafter's instructions never mention JSON.
- `lib/server/rooms/outcomes.ts:175`: a bare `catch {}` with no `logError`.
- The 003 run-end path (`lib/server/rooms/runs/steps.ts` `draftRunOutcome`): a failed draft leaves no trace on the run (no `outcomeId` and no failure flag).

## Root Cause Hypothesis

Confidence: **high**. The provider's JSON-mode rule plus a prompt without "json" causes the failure, and the bare catch hides it.

## Proposed Remediation

**Preferred:**
1. Add one line to the drafter's instructions: "Reply with a JSON object that matches the schema."
2. Log the caught error with `logError`, which redacts. Include the provider id and the error class, never the prompt.
3. When a run's draft fails, record it on the run (for example `outcomeError`, or an end note), and show "The outcome draft failed. Draft it again." in the run panel and in Past runs, linking to the manual Draft outcome.

**Alternatives:**
- Set `supportsStructuredOutputs` per provider in the OpenAI-compatible provider config. Mentioning JSON is simpler and harmless for all providers.

**Files likely to change:**
- `lib/server/rooms/outcomes.ts`
- `lib/server/rooms/runs/steps.ts`
- `components/rooms/run-panel.tsx`
- possibly a migration, if failure is stored as a column; an existing note field may do

**Tests to add or update:**
- Mock-model test: a drafter model that throws unless the prompt contains "json" gives a draft after the fix.
- Integration test: a failing drafter on a run shows the failure on the run DTO and logs an error.
- Unit test: the instructions contain "json".

## Risks & Considerations

- The prompt text changes, so check any mock-model rules that match the drafter's instructions (`OUTCOME_DRAFT_MARKER`).
- Logging must not include room content or secrets (AGENTS.md).
- Not Q14: HOLD and the outcome rules don't change.

## Open Questions

- [NEEDS CLARIFICATION: Should the gpt-oss `reasoning_content` tool-turn failure get its own issue? Recommended: yes.]

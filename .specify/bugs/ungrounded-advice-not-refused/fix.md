# Bug Fix: Ungrounded replies give full advice under the "Not grounded" label, and refusals vary between rooms

- **Slug**: ungrounded-advice-not-refused
- **Fixed**: 2026-11-29
- **Assessment**: ./assessment.md
- **Status**: applied (the preferred remediation: prompt plus deterministic detection and a visible notice)

## Summary

Two layers, as the owner chose on 2026-11-29 ("Prompt + detect & warn"):

- **Prompt (model behaviour):**
  - With no passages, the instructions now say plainly that a question, or a request for advice, a
    recommendation or an opinion, gets a one- or two-sentence "my sources don't cover it" and nothing
    else.
  - The refusal rule covers advice, recommendations and opinions, not only information.
  - The tool fallbacks no longer say "answer from your knowledge".
  - In rooms, other members' replies are never the speaker's evidence. A persona may still react to
    them in discuss and facilitator turns (owner's choice), but gives no recommendation of its own.
- **Code (deterministic):** after each turn, an ungrounded reply to a question is checked:
  - The check runs only when there were no passages, no tool results and no proposals.
  - The reply is stored with `refusal: true` or `false`.
  - A reply that answered anyway gets a notice above its text: "This persona's knowledge doesn't cover
    this. The reply below isn't from its sources." The footer label stays.
  - A warning is logged, so the rate is visible.
  - The same reply gets the same flag in every room.

## Changes

| File                                                                   | Change   | Notes                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/server/ai/instructions.ts`                                        | modified | `<no_evidence>` section when no passages matched (with a "you may call a tool first" line when tools exist); refusal rule widened; "Say when you are uncertain about what the passages say"; the three tool fallbacks say "answer from your passages, or say they don't cover it" |
| `lib/server/rooms/history-view.ts`                                     | modified | room intro: other personas' replies are never your evidence; with no passages of your own, say so and give no recommendation; you may still respond to their views                                                                                                                |
| `lib/server/ai/refusal.ts`                                             | added    | `saysNotCovered` and `statesFigure` (moved from the benchmark judge), and `asksSomething` (a question or request vs. a statement, greeting or preference)                                                                                                                         |
| `lib/server/benchmarks/judge.ts`                                       | modified | imports and re-exports the moved functions; behaviour unchanged                                                                                                                                                                                                                   |
| `lib/server/chat/turn-core.ts`                                         | modified | after citations: sets `refusal` on a complete, ungrounded reply to a question with no passages, tool results or proposals; `logWarn("chat.ungrounded_answer")` with ids only                                                                                                      |
| `lib/chat/types.ts`                                                    | modified | optional `refusal?: boolean` in `PersonaMessageMetadata` and `metadataSchema`                                                                                                                                                                                                     |
| `lib/chat/grounding.ts`                                                | added    | `showsUncoveredNotice(meta)`                                                                                                                                                                                                                                                      |
| `components/chat/message-item.tsx`                                     | modified | the notice above the reply, in the existing amber `source-banner` style (`role="note"`); applies in chat and rooms                                                                                                                                                                |
| `tests/unit/no-evidence-instructions.test.ts`                          | added    | prompt and room-view wording                                                                                                                                                                                                                                                      |
| `tests/unit/refusal.test.ts`                                           | added    | detector, question check, notice rule                                                                                                                                                                                                                                             |
| `tests/integration/ungrounded-advice.test.ts`                          | added    | chat and room turns with a scripted model                                                                                                                                                                                                                                         |
| `tests/unit/memory-instructions.test.ts`, `tests/unit/markers.test.ts` | updated  | match the widened rule                                                                                                                                                                                                                                                            |

## Tests Added or Updated

- `tests/unit/no-evidence-instructions.test.ts`:
  - the no-evidence section appears only without passages, covers advice, recommendations and opinions,
    and keeps preferences on the memory rules;
  - the widened rule;
  - no "answer from your knowledge" in the tool lines;
  - every room turn kind (reply, discuss, open, close) carries the "never your evidence" rule.
- `tests/unit/refusal.test.ts`:
  - the mock model's refusal counts as a refusal, and advice does not;
  - `asksSomething` on questions, requests, preferences and greetings;
  - `showsUncoveredNotice` shows only for a complete, ungrounded reply with `refusal: false`.
- `tests/integration/ungrounded-advice.test.ts`:
  - scripted advice with no sources gives `grounded: false, refusal: false`;
  - the mock refusal gives `refusal: true`;
  - a preference statement isn't checked;
  - two rooms, two members each, give the same flag for the same reply.
- The 4 new prompt tests and 3 new integration tests failed before the change (`refusal` missing; no
  no-evidence section).

## Local Verification

- `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm design:check`: pass.
- `pnpm test:unit`: 102 files, 693 tests pass.
- `pnpm test:integration`: 138 files, 830 tests pass (including chat-grounded, rooms-grounding,
  benchmark and memory suites).
- e2e (desktop, `E2E_PORT=3210`): `grounded-chat`, `polish`, `rooms` and `try-sandbox`: 5 passed. The
  mock model's refusals show no notice.
- Not verified: the refusal rate on real models. CI uses the mock model, which always refuses with no
  passages.

## Deviations from Assessment

- **Added `asksSomething`.** The assessment's check would have flagged any ungrounded reply that isn't
  a refusal, including greetings and thanks. The check now runs only when the owner's message asks for
  something (a "?" or a leading question or request word). A preference with no proposal isn't flagged.
- **No new CSS.** The notice reuses the existing amber `source-banner` style, which already meets the
  contrast rules, instead of new alert styling.
- **No SC-003 benchmark questions added.** The 017 honest_refusal check already uses `saysNotCovered`.
  Adding advice-style questions to its set is a follow-up, so the change to the benchmark stays separate.
- Not Q14 (owner's decision): approvals, memory and tool permissions behave as before. Only the
  fallback wording next to the tool rules changed.

## Follow-ups

- Rerun the issue's two-room test on the deployed model, and run the 017 benchmarks before and after,
  to see the real refusal rate.
- Add advice and "should we…" questions to the 017 honest_refusal set (SC-003, ≥90%).
- If the rate stays under 90%, consider the short-circuit or buffer-and-replace options from the
  assessment.
- `saysNotCovered` accepts "my sources don't cover this, but I'd buy it" as a refusal. Tighten it if
  the logs show such replies.

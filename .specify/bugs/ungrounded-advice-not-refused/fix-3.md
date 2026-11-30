# Bug Fix 3: The every-clause rule flagged most real refusals

- **Slug**: ungrounded-advice-not-refused
- **Fixed**: 2026-11-29
- **Replaces**: the `isPlainRefusal` part of ./fix-2.md · **What found it**: ./test.md (Retest)
- **Status**: deployed in #32; checked live, ./test.md (Final check)

## Summary

Fix 2 (#31) required every clause of a reply to be a refusal. On production, 6 of 8 correct refusals to the question, and all 8 Discuss replies, showed the "isn't from its sources" notice. Personas refuse in character and at length. `isPlainRefusal` is removed; the notice uses `saysNotCovered` again, with fix 2's wider phrasings and one more ("references").

## Measurement

| Notices shown                         | Before fix 2 | Fix 2 | Now |
| ------------------------------------- | ------------ | ----- | --- |
| Retest, question (8 correct refusals) | 0            | 6     | 0   |
| Retest, Discuss (8)                   | 1            | 8     | 0   |
| First live check (8 correct refusals) | 1            | 0     | 0   |

The "now" column was measured on the replies the change was made from, so it isn't an unseen result. All 24 come from one model (`deepseek-v4.1-flash`, recorded for the retest only) and one question.

**The cost.** On 60 advice replies written by the code's author for fix 2, the notice appears on 13 (20 before fix 2): the wider phrasings also match some advice that mentions the sources. None of the 24 live replies gave advice, so how often this happens for real isn't known.

## Changes

| File                                                                  | Change                                                                     |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `lib/server/ai/refusal.ts`                                            | `isPlainRefusal` and its lists removed; "references" added                 |
| `lib/server/chat/turn-core.ts`                                        | the stored flag uses `saysNotCovered`                                      |
| `tests/unit/refusal.test.ts`, `tests/fixtures/refusal-phrasings.json` | the 16 retest replies, word for word; the author-written phrasings removed |
| `tests/integration/ungrounded-advice.test.ts`                         | two live refusals through a chat turn to the stored flag                   |

## Follow-ups

- Catching advice that follows a stated gap needs a model-based check, not more patterns.
- Advice-style questions for the 017 honest_refusal check (SC-003).
- Replies saved while fix 2 was live keep their wrong notice.
- Lesson: measure text checks on real replies before shipping.

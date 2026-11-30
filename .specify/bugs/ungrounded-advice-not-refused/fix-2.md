# Bug Fix 2: The refusal detector was wrong in both directions

- **Slug**: ungrounded-advice-not-refused
- **Fixed**: 2026-11-29
- **Assessment**: ./assessment.md · **First fix**: ./fix.md · **What found it**: ./test.md
- **Status**: deployed in #31; `isPlainRefusal` was removed by ./fix-3.md, because it flagged most real refusals

## Summary

The production check found a proper refusal ("nothing in my sources covers…") labelled as an unsupported answer. The opposite was also true: "My sources don't cover this, but I'd buy it" and "Yes, buy it. There's no data showing a downside" got no notice.

- `saysNotCovered` (the benchmark and the notice) recognises more ways of stating the gap.
- `isPlainRefusal` (the notice only, new) requires every clause to refuse, decline or point elsewhere. Anything left over is treated as an answer. It also caps length at 100 words. It errs towards showing the notice.

A first version listed advice phrases. It passed its own tests and caught 0 of 14 advice replies it hadn't been written against, so it was replaced.

## Measurement

Phrasings were written in batches, each before seeing the result. Batches 1 to 3 then informed changes; batch 4 didn't, so it is the fairest estimate. All were written by the same author as the code, so real model wording may do worse.

| Batch 4 (unseen)       | Before | After |
| ---------------------- | ------ | ----- |
| Advice gets the notice | 6/15   | 14/15 |
| Refusals get none      | 7/15   | 10/15 |

All eight live replies from test.md are classified correctly. Batch 4's six misses are recorded as expected failures in `tests/fixtures/refusal-phrasings.json`.

## Changes

| File                                                                  | Change                                                |
| --------------------------------------------------------------------- | ----------------------------------------------------- |
| `lib/server/ai/refusal.ts`                                            | more gap phrasings; `isPlainRefusal`                  |
| `lib/server/chat/turn-core.ts`                                        | the stored flag uses `isPlainRefusal`                 |
| `tests/unit/refusal.test.ts`, `tests/fixtures/refusal-phrasings.json` | live replies, both error directions, each guard alone |
| `tests/integration/ungrounded-advice.test.ts`                         | both errors, through a chat turn to the stored flag   |

## Effects and limits

- The 017 benchmark's honest_refusal check passes more correct refusals, so scores aren't comparable with earlier runs. It still accepts a refusal followed by advice.
- About a third of unseen refusal wordings still get the notice. The footer label is unaffected.
- Replies saved before the fix keep their flag.
- English only, as before.
- Not Q14: approvals, memory and tool permissions are unchanged.

## Follow-ups

- Deploy, then rerun test.md's check with advisory personas.
- If false notices are common in the logs, a model-based check would generalise better than more patterns. It costs a call per ungrounded reply.

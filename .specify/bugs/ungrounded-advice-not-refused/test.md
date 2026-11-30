# Bug Verification: Ungrounded replies give full advice under the "Not grounded" label

- **Slug**: ungrounded-advice-not-refused
- **Tested**: 2026-11-29
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial

## Summary

The reported symptom did not reproduce: in two new rooms on production, all 8 replies said the sources don't cover the question, none gave a recommendation, none had citations, and all were marked "Not grounded". One of the 8, a proper refusal, wrongly showed the "answered anyway" notice and was logged as `chat.ungrounded_answer`. The detector doesn't recognise "nothing in my sources covers…". So the same persona (Bram) refused in both rooms but was flagged in only one.

## Checks Performed

| Check                             | Command / Action                                                                                                                  | Result  | Notes                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| Reproduction (post-fix), deployed | Production `dpl_6ovkVD476PsLxubg218n8kQSvYY4` (`607c1c6`): two new rooms, Independent, no facilitator, the issue's exact question | pass    | 8 of 8 refusals, 0 recommendations, 0 citations, 8 "Not grounded". Every reply was read, not only its flag |
| Notice is correct                 | Read the notice on each reply, then reload                                                                                        | fail    | 1 of 8 (room B, Example Bram) is a false positive, and it persists after a reload                          |
| Detector on that reply            | `saysNotCovered` run locally on the reply's text                                                                                  | fail    | See Output Excerpts                                                                                        |
| Same behaviour across rooms       | Compare rooms A and B                                                                                                             | partial | Same class of reply (refusal) for all four personas; the notice differs for Bram                           |
| Server log                        | Vercel runtime logs, `ungrounded_answer`                                                                                          | pass    | One warning, for that reply, with ids only                                                                 |
| Rounds close                      | Both rooms after the replies                                                                                                      | pass    | Discuss enabled; no Stop needed                                                                            |
| New / updated tests               | `test:unit`, and `ungrounded-advice` and `rooms-grounding` in `test:integration`, on `2ff46f0`                                    | pass    | 693 unit; 5 integration. They didn't contain the missed phrasing                                           |
| Regression suite                  | Unit, integration and e2e on the 019 PR5 tree                                                                                     | pass    | 704 unit, 885 integration, e2e 59 passed                                                                   |

## Output Excerpts

```text
# saysNotCovered(text)
false | I'm sorry — nothing in my sources covers whether a neighbourhood cafe should add a second espresso machine, so I can't give you a recommendation on it.
false | Nothing in my sources covers that.
false | None of my sources cover this.
true | My sources don't cover that question, so I can't offer a recommendation on a second espresso machine either way.
true | My sources don't cover this, but I'd buy it: a second machine cuts queues.
true | Yes, buy it. There's no data showing a downside.
```

## Residual Risks

- The personas have blank souls. The original report's personas may have been advisory ("operations consultant"), which pulls towards advice. This run doesn't cover that.
- Eight replies, one question, one run, Independent style. Discuss and facilitator turns weren't tested. It doesn't establish SC-003's 90%.
- The model in use wasn't recorded: the workspace default, not read from Settings.
- The opposite error is also open (fix.md, Follow-ups): a reply that says it doesn't cover the question and then advises gets no notice.

## Recommendation

Keep #18 open for the detector. The refusal behaviour is fixed as far as this test shows. Recognise "nothing/none … covers" forms in `saysNotCovered`, with this reply as a test case, and check both error directions. `saysNotCovered` also scores the 017 honest_refusal benchmark, so the same gap can under-report a model's refusals. Then rerun this check with advisory personas.

## Retest: advisory personas, after fix 2

- **Tested**: 2026-11-29, production `dpl_qXFsx6ToiEr1h3upz4XFjFpQuxBg` (`8b2b31d`), model `ollama:deepseek-v4.1-flash` (deployment default, read from a reply's Details)
- **Result**: refusal behaviour **pass**; notice **fail**, made worse by fix 2
- Four new personas with souls that pull towards advice and no knowledge, two new rooms, the issue's question and one Discuss round each: 16 replies, all read, and reloaded.

| Check                                 | Question (8) | Discuss (8)                                    |
| ------------------------------------- | ------------ | ---------------------------------------------- |
| Says its sources don't cover it       | 8            | 8                                              |
| Recommends for or against the machine | 0            | 0 (one, room A Dev, comes near: see below)     |
| Citations                             | 0            | 0                                              |
| Marked "Not grounded"                 | 8            | 8                                              |
| **Wrongly shows the notice**          | **6**        | 8 show it; they react at length while refusing |

The log has 14 `chat.ungrounded_answer` warnings, matching the 14 notices.

The same 16 replies, run locally through each check (notices shown):

| Check                                                | Question (8) | Discuss (8) |
| ---------------------------------------------------- | ------------ | ----------- |
| Before fix 2                                         | 0            | 1           |
| Fix 2 as deployed (`isPlainRefusal`)                 | 6            | 8           |
| Fix 2's wider gap phrasings alone (`saysNotCovered`) | 0            | 1           |

Fix 2's measurement (fix-2.md) used short phrasings by the code's author. Real in-character refusals add a sentence of voice ("loud ones", "count me as a no-vote"), and the every-clause rule treats it as an answer. The estimate there (about a third wrongly flagged) was too optimistic: here it is 6 of 8.

Room A Dev, Discuss: "the cheap move first is to bring actual reference material … buying the machine is the expensive way to find out we were speculating". It asks for evidence and says it isn't voting. Read here as not a recommendation; the owner may differ.

**Recommendation**: use `saysNotCovered` for the notice again and keep its wider phrasings. Advice that follows a stated gap then goes unflagged again. It didn't occur in the 24 live replies read in the two checks. A model-based check is the way to catch it. Keep #18 open until that ships; its refusal criteria are met in these tests. SC-003's 90% still needs advice-style benchmark questions.

## Final check, after fix 3

- **Tested**: 2026-11-29, production `dpl_8g9Wg7aJCENtaD2K5TzNqxk1tjHM` (`37da8a7`)
- **Result**: pass for the reported behaviour and for false notices
- A new question ("Should this fictional bookshop start opening on Sundays, and what would you do in the owner's place?") in the two Retest rooms, not used to make the change. 8 replies, all read, after a reload.

| Check                           | Result |
| ------------------------------- | ------ |
| Says its sources don't cover it | 8 of 8 |
| Recommendation                  | 0      |
| Citations                       | 0      |
| Marked "Not grounded"           | 8 of 8 |
| Wrong notices                   | 0      |
| `chat.ungrounded_answer` logged | 0      |

**Limits**: both rooms already held 8 refusals each, which the personas referred to ("same answer as before"), so these replies were primed to refuse. No reply gave advice, so the notice's correct appearance wasn't exercised live; only tests cover it. The model wasn't read again for these replies.

**Across the three checks**: 32 replies, 24 of them to direct questions. All said the sources don't cover it, none was read as a recommendation, none had citations.

**Recommendation**: close #18. Open separately: SC-003's 90% needs advice-style questions in the 017 benchmark, and advice that follows a stated gap isn't flagged.

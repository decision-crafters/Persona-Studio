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

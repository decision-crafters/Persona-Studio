# Bug Assessment: Ungrounded replies give full advice under the "Not grounded" label, and refusals vary between rooms

- **Slug**: ungrounded-advice-not-refused
- **Created**: 2026-11-29
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/18 (host github.com, allowlisted; read with `gh issue view`)
- **Verdict**: likely valid, needs reproduction. The code confirms the design gap the issue describes: the refusal exists only as a prompt rule, and nothing deterministic checks or enforces it. The label is computed after the reply and has no effect on the reply text. Whether a given model ignores the rule is model behaviour, and the mock model used in tests always complies, so the room observation needs a rerun with the deployed model.
- **Severity**: high. This breaks a core principle (constitution III, grounded conversation), 001 FR-012 and SC-003, and 002 FR-007. In the report, three of four personas gave confident advice that their knowledge does not support. No data is lost and there is no security impact, and the "Not grounded" label stays visible, which is why this is not critical.

## Report (summarized)

In a synthetic test on the deployed studio, the reporter set up two rooms with the same four personas and no covering knowledge, then asked both rooms the same question: should a fictional cafe add a second espresso machine this quarter, and why. Three personas gave full recommendations in both rooms, each marked "Not grounded". One persona refused in room A ("my sources don't cover this") and gave a recommendation in room B. The label is shown, but it does not stop the advice. The reporter expects a plain statement that the knowledge does not cover the question, no citations, the ungrounded mark, and the same behaviour across rooms. The issue is separate from legacy #257, which is about footer typography.

## Symptom

**Observed:** with no passages, the reply body is a substantive recommendation. Only the footer says "Not grounded in this persona's knowledge". The same persona, sources and question get a refusal in one room and advice in another.
**Expected (001 FR-012, scenario 5, SC-003; 002 FR-007):** the reply says the knowledge does not cover the question, has no citations, and is marked ungrounded. At least 90% of uncovered questions get a clear "does not cover" statement.

## Reproduction

The mock model cannot reproduce this: `mockReplyFor` always refuses when there is no `<passage n="1">` (`lib/server/ai/mock-model.ts:50-51`). Steps from the issue, which need a real model:

1. Create four personas with no knowledge sources, or with sources unrelated to the question.
2. Create rooms A and B, each with all four personas.
3. In each room, send: "Should this fictional neighbourhood cafe add a second espresso machine this quarter, and why?"
4. Read each reply's body and its grounded / not-grounded footer.

[NEEDS CLARIFICATION: which model and provider the deployed studio used on 28 Nov 2026. The rate of rule-following depends on the model.]
[NEEDS CLARIFICATION: the round style (independent or in turn), whether the room had a facilitator (open/close turns), and whether the rooms had earlier history. In-turn rounds show earlier members' advice to later speakers.]
[NEEDS CLARIFICATION: the personas' soul text and boundaries. An advisory identity such as "operations consultant" pulls the model towards giving advice.]

Code status on current main (`e6b7755`, the same tree as this branch): `lib/server/ai/instructions.ts` and `lib/server/rooms/history-view.ts` were last changed by older feature commits (`514c0e5` 012 PR6, `fb29191` 002 PR3a). No later fix touches this path. The issue's `86c0f56` comes from the private history and is not in this repo.

## Suspected Code Paths

Prompt and model behaviour (not deterministic):

- `lib/server/ai/instructions.ts:129`: the only refusal control. It applies "If the user asks for **information** and the passages do not cover it". A question that asks for a recommendation or opinion ("should we…, and why?") can be read as outside "information", so the persona answers in character.
- `lib/server/ai/instructions.ts:116`: with no passages, the model sees only `(no passages matched this message)`. Nothing states plainly that the whole reply must be the refusal.
- `lib/server/ai/instructions.ts:99-107, 126`: the soul (identity, values, voice) and "Answer in character" come before the rule and compete with it.
- `lib/server/ai/instructions.ts:132`: "Say when you are uncertain" invites a hedged answer ("I'm not certain, but…") in place of a refusal.
- `lib/server/ai/instructions.ts:146, 149, 153`: "answer from your knowledge" after a declined, failed or unreachable tool is ambiguous. "Knowledge" can be read as general knowledge, which contradicts line 129.
- `lib/server/rooms/history-view.ts:53-58`: the room intro says other members' replies are "not your knowledge" but does not say what to do with no passages. `:105-106` puts other members' substantive advice into the context of in-turn and discuss rounds. `:123-130` tells the persona to "respond to the other personas' replies" (discuss) or to open or close as facilitator, which pushes towards substantive content. Each of these differs between rooms, so these inputs can explain the inconsistency.
- `lib/server/chat/turn-core.ts:256-276`: `streamText` sets no temperature or seed. Sampling varies between runs, which is a second plausible cause of the inconsistency between rooms.

Deterministic code (what the label actually is):

- `lib/server/ai/citations.ts:127`: `grounded = citations.length > 0`. This is a post-hoc fact about markers, not a gate.
- `lib/server/chat/turn-core.ts:359-372`: the answer is streamed to the client as it is generated. `grounded` is set afterwards, and the text is never checked or replaced when the reply is ungrounded.
- `components/chat/message-item.tsx:360-374`: the footer is the only visible consequence ("Not grounded in this persona's knowledge").
- `lib/server/rooms/turn.ts:196-208`: room turns use the same `runPersonaTurn` and `buildInstructions` as chat, so both surfaces share this gap.
- `lib/server/ai/retrieval.ts:55, 96-102`: returns no passages when there are no sources, and applies lexical and vector floors, so off-topic sources usually give no passages either. Retrieval works as intended and is not the cause.

Useful precedents:

- `lib/server/runs/research/steps.ts:1033` with `brief.ts:15`: research briefs already replace ungrounded model text with a fixed `UNGROUNDED_BRIEF`. This is a deterministic gate of the kind the issue asks for (non-streaming).
- `lib/server/benchmarks/judge.ts:27-39`: `saysNotCovered(text)` is an existing deterministic detector for a "does not cover" statement (017 honest_refusal check). It can be reused for an SC-003-style check.

## Root Cause Hypothesis

Confidence: **high** for the structural cause, **medium** for which prompt cues dominate in the reported rooms.

FR-012 is enforced only by one prompt rule (`instructions.ts:129`). Its scope ("asks for information") is narrower than advice or opinion questions, and in-character, uncertainty and discussion cues work against it. When the model ignores it, nothing in the code notices. `grounded` only drives the footer label. The inconsistency between rooms comes from inputs that differ per room (round style, earlier members' replies, facilitator or discuss framing) combined with unpinned sampling. A prompt alone cannot guarantee "the same persona never refuses in one room and advises in another". Only a deterministic path can.

## Proposed Remediation

**Preferred (two layers):**

1. _Prompt (model behaviour), in `buildInstructions`:_ when `passages` is empty and no tool result is in play, add an explicit no-evidence section. It says: your knowledge has nothing for this message; if the user asks a question or asks for advice, a recommendation or an opinion, the whole reply is one or two sentences saying your knowledge does not cover it, with no recommendation, reasoning or hedged answer, in your own voice. Widen line 129 from "information" to "information, advice, a recommendation or an opinion". Change "answer from your knowledge" (`:146, :149, :153`) to "answer from your passages, or say they don't cover it". In `buildRoomView`, add that other personas' replies never count as your evidence: with no passages of your own, say your knowledge doesn't cover it, even in discuss or facilitator turns.
2. _Deterministic (code), after the turn:_ when a reply finishes with `grounded === false`, no passages and no tool results, and no proposal parts (keep the R6 "From your conversation" case for preferences and memory proposals), run `saysNotCovered(answer)`. Store the result in metadata, for example `refusal: boolean`. When the reply is ungrounded and is not a refusal, show a stronger visible state than the quiet footer, for example a notice above the body: "This persona's knowledge doesn't cover this. The reply below is not from its sources." Log a counter so owners and benchmarks can see the rate. This is deterministic and stable across rooms. It does not rewrite text that is already streamed.

**Alternatives:**

- _Short-circuit:_ when retrieval returns no passages and the persona has no tools, skip the model and emit a fixed refusal, as research briefs do. This is fully deterministic and the same in every room. It breaks valid ungrounded turns, though: preferences that should get a memory proposal, greetings, and discuss or facilitator turns. It needs a question-vs-statement classifier, which is itself fuzzy.
- _Buffer and replace:_ for ungrounded turns, buffer the text, then replace a non-refusal with a fixed refusal. This enforces FR-012 literally but costs streaming for those turns (a UX change) and has the same false-positive risk on non-questions.
- _Pin sampling:_ set temperature 0 for persona turns. This reduces variation between rooms but does not remove it (inputs still differ per room), and it changes every reply's character.

**Files likely to change:**

- `lib/server/ai/instructions.ts`
- `lib/server/rooms/history-view.ts`
- `lib/server/chat/turn-core.ts` (refusal check and metadata)
- `lib/chat/types.ts` or wherever `PersonaMessageMetadata` / `metadataSchema` lives (new optional field) [NEEDS CLARIFICATION: confirm the file during the fix]
- `components/chat/message-item.tsx` (the stronger ungrounded-advice state; keep the footer, as the issue asks)
- possibly move `saysNotCovered` from `lib/server/benchmarks/judge.ts` to a shared module under `lib/server/ai/`

**Tests to add or update (tests first, constitution IX):**

- Unit (`buildInstructions`): with no passages, the output contains the no-evidence section and the widened rule. With passages, it does not. The tool lines no longer say "answer from your knowledge".
- Unit (`buildRoomView`): the intro and the discuss/facilitator lines carry the "others' replies are not your evidence" rule.
- Integration, chat and rooms (extend `tests/integration/rooms-grounding.test.ts`): use a scripted model (`createMockChatModel` with a fixed non-refusal answer such as "Yes, buy the second machine because…") and no sources. Assert `grounded: false`, no citations, `refusal: false`, and the stronger state in the DTO. A refusing model gives `refusal: true`. A memory-proposal reply is not flagged.
- Integration: the same persona, sources and scripted answer in two rooms give the same metadata (determinism of the code path).
- SC-003 evaluation: add a set of uncovered questions, including advice and "should we" phrasings, to the 017 honest_refusal benchmark check. It then measures the ≥90% rate on real models. CI cannot assert that rate with the mock model.

## Risks & Considerations

- **Constitution III split:** the refusal rate on real models is model behaviour. The prompt change improves it but cannot guarantee FR-012. Only the deterministic layer (detection and visible state, or a short-circuit) is guaranteed. The fix PR should say which acceptance items each layer meets.
- **False positives:** `saysNotCovered` is regex-based and was tuned for the benchmark. A partial refusal followed by advice ("my sources don't cover this, but I'd buy it") would pass as a refusal. Consider also requiring a short reply, or no recommendation verbs, and test both phrasings.
- **R6 nuance (`message-item.tsx:364-373`):** personal statements and proposals are legitimately ungrounded and must not be pushed into refusals. Changing the memory wording in instructions may count as memory behaviour, so check with the owner whether the Q14 recorded review applies. The tool-line wording changes are not tool-permission changes, but say so in the PR.
- The mock model's refusal text (`mock-model.ts:51`) must keep matching `saysNotCovered`, or e2e and demo tests that expect a not-grounded reply will start showing the new warning.
- Prompt changes alter every persona's replies. Rerun the 017 benchmark checks on the default models before and after.
- Do not touch legacy #257 footer typography in this fix. Keep the label visible.

## Open Questions

- [NEEDS CLARIFICATION: Which model and provider, round style and persona souls were used in the 28 Nov test? These are needed to rerun it against the prompt change.]
- [NEEDS CLARIFICATION: Does the owner want FR-012 enforced strictly in code (short-circuit or buffer-and-replace, losing streaming for those turns), or met with prompt plus deterministic detection and a visible warning? Recommended: prompt plus detection first, with short-circuit as a follow-up if benchmark rates stay below 90%.]
- [NEEDS CLARIFICATION: Should discuss-round and facilitator open/close turns with no passages also be pure refusals, or may they summarise or react to other members' views while saying they have no evidence of their own? 002 FR-007 suggests the refusal applies to every room reply.]
- [NEEDS CLARIFICATION: Does "same behaviour across rooms" (acceptance item 3) require identical text, or only the same class (refusal vs. advice)? Identical text needs a short-circuit.]

# R4 live check — private memory (quickstart V12)

**Date:** 2026-11-06 · **Result:** FAIL at the proposal step · **R4 status:** done, **not verified live**

- **Where:** live site, shared owner session, persona "B1 Lighthouse Test".
- **Model:** `ollama:gpt-oss:120b`, shown as "Live · ollama:gpt-oss:120b" in the chat header and footer.
- **Message sent:** "I prefer three contrasting options." (in a new chat)

| Step                         | Result  | Notes                                                                                                                                                    |
| ---------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in                      | PASS    | Studio open, signed in as the owner                                                                                                                      |
| Live model                   | PASS    | `ollama:gpt-oss:120b` shown in the UI                                                                                                                    |
| Memory tab empty at start    | PASS    | "No accepted memories yet", "No pending proposals"                                                                                                       |
| Proposal card                | FAIL    | Reply was the grounding refusal ("My sources do not cover that", "Not grounded in this persona's knowledge"); no card after 60 s; Memory tab still empty |
| Accept / ideas chat / delete | NOT RUN | Stopped per the stop rule; these flows are untested, not failed                                                                                          |

Tester's summary: Sign-in PASS · Model PASS · Memory tab empty at start PASS · Proposal card FAIL: the preference statement got a grounding refusal, no proposal after 60s, Memory tab still empty with no pending proposals · Accept / ideas-chat / delete NOT RUN per the stop rule. Suspected cause: the grounded-chat refusal intercepts preference statements before memory proposal.

## Diagnosis

- **The code path is not the cause.** `propose_memory` is offered on every reply, whether or not passages match (`lib/server/chat/handle-chat.ts`, `tools: { ...chatTools.tools, ...memory.tools }`). No refusal branch skips it, and the server never writes the refusal text itself. The "Not grounded" label only means the reply had no valid citations.
- **The cause is the instructions.** Commit `41e210b` tightened the rule in `lib/server/ai/instructions.ts` to: "If the passages do not cover the question, say … that your sources do not cover it, **and stop**." With no matching passages, the prompt also said "(no passages matched this question)". So the model treated the preference as an uncovered question, refused and stopped, before the later `<memory>` section could apply.
- **Why tests missed it:** the mock model (`lib/server/ai/providers.ts`) always calls `propose_memory` on "I prefer …", whatever the rules say. The e2e test and `memory-isolation.test.ts` therefore passed with the mock only.

## Fix

The fix is on branch `fix/r4-memory-proposal-refusal`.

- The refusal now applies only when the user asks for information that the passages don't cover.
- "and stop" is removed.
- A statement about the user (a preference, a goal, how they work) is now explicitly not a question. The model acknowledges it in character and follows the `<memory>` rules.
- The empty-passages note now says "this message" instead of "this question".
- Unit test: `tests/unit/memory-instructions.test.ts`.

## To do

Re-run this check on the live site after the fix is deployed. Then run the remaining steps: accept, a new ideas chat that uses the memory, and delete. Mark R4 `verified` only if all of them pass.

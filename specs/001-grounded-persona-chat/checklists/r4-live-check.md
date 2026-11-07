# R4 live check — private memory (quickstart V12)

**Date:** 2026-11-06 · **Result:** FAIL at the proposal step · **R4 status:** verified live after the rerun below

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

## Rerun after the fix — 2026-11-06

> R4 rerun (2026-11-06, post-fix fd35504 / PR #18, B1 Lighthouse Test, live ollama:gpt-oss:120b): OVERALL PASS — proposal card on preference statement PASS, nothing saved pre-accept PASS, accept + Memory tab listing PASS, new chat follows preference (three contrasting options) PASS, delete PASS, post-delete chat no longer follows it PASS, negative control (Reykjavik weather) still grounding-refused PASS. Final memory state empty. Notes: Memory tab slow to load; pending proposals not mirrored in Memory tab; "Not grounded" tag also appears on engaged preference replies.

- **Production deploy:** `lumina-nk10sbia8`, deployed from a clean tree at `fd35504`.
- **Chats:**
  - [Preference statement and proposal card](https://example.vercel.app/personas/fc896f61-989b-462e-8b3c-e58616894218/chat/83f2be21-c0a7-4e05-9709-9b0a480ba882)
  - [Ideas chat with the memory](https://example.vercel.app/personas/fc896f61-989b-462e-8b3c-e58616894218/chat/905bcd88-6734-4e1f-ab45-24af71e50014)
  - [Ideas chat after deletion](https://example.vercel.app/personas/fc896f61-989b-462e-8b3c-e58616894218/chat/d6d6be3d-51a5-437a-a46b-7c86aa45d790)
  - [Negative control](https://example.vercel.app/personas/fc896f61-989b-462e-8b3c-e58616894218/chat/6c6d9b99-bb5d-4095-a67b-67324c1de8ac)
- **Follow-ups (non-blocking, under R6 polish):**
  - (a) The Memory tab shows blank lists while it loads. Add a loading state.
  - (b) Pending proposals aren't listed in the Memory tab while the in-chat card is live.
  - (c) The "Not grounded" tag on replies that engage with a preference reads as a refusal. Separate personal or memory replies from ungrounded factual answers.

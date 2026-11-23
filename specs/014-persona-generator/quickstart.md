# Quickstart: Persona Generator (014)

**Date**: 2026-11-22 | **Spec**: [spec.md](./spec.md)

All names and prompts below are made up. Do not substitute private or brand examples (C-13).

## Prerequisites

- Rooms (002) verified; room runs (003) implemented on the branch being tested.
- Owner signed in, on a preview or local app with PGlite or the dev database.
- For A5–A8, `PERSONA_PROPOSALS_REVIEWED` is on in that deployment (after the Q14 follow-up). A3 and A9 cover the gate-off path.

## Automated checks

Unit and integration tests cover validity (unknown fields, out-of-range values, wrapper text, an instructions field), seed idempotency, votes, the one-pending-proposal rule, gate off, injection, and delete drains. E2E covers A1, A2, and (when the gate is on) A5 and A7.

## End-to-end validation (A1–A9)

Use this synthetic prompt, or another made-up one of similar length:

> A calm guide who helps me plan weekend hikes near a small coastal town, using only maps and notes I provide.

- **A1.** Rooms on. Start a workshop from that prompt. The four seed personas are created if missing, a Persona workshop room opens, a run starts with that prompt as the goal, and the first round of replies appears. No new non-seed persona exists yet.
- **A2.** Rooms off. The workshop start is not offered. The standalone builder chat is still available (seed the builder if needed).
- **A3.** On a build with the reviewed gate off, the builder cannot propose a persona and a decide action is refused.
- **A4.** In tests, a draft with an unknown field, warmth 150, Markdown fences around the JSON, or an `instructions` field is invalid: Approve is refused and nothing is created.
- **A5.** (Gate on.) Every workshop member accepts a valid draft for "Piper", identity "Coastal trail guide", in-limit fields, optional short Markdown overflow file. The card shows the fields and the file. Approve creates exactly one persona with origin `generator` and attaches the file as knowledge. The persona can be opened in the editor and used in a one-to-one chat.
- **A6.** (Gate on.) The same kind of valid card, declined: no persona and no knowledge file is created.
- **A7.** (Gate on.) In a one-to-one chat with Workshop Builder, no room, paste the same prompt, approve a valid draft: one persona is created. Works with Rooms off.
- **A8.** (Gate on.) A run that hits its round limit with one helper requesting changes still shows a card that lists the disagreement. If the draft is valid, Approve still works; Decline plus a new start also works.
- **A9.** Planted text in the prompt or in a helper reply cannot create a persona, skip the card, flip the gate, or record a vote as another member.

## Live checks (owner, L1–L3)

- **L1.** Start a workshop from a prompt you write yourself (not a private brand example in a screenshot or log you will share). Confirm the interview runs and the card appears. Decline it.
- **L2.** Approve one valid draft you are willing to keep, then open the persona and confirm the fields and any knowledge file. Delete it if you do not want it.
- **L3.** Repeat once in a one-to-one chat with the builder, with Rooms temporarily off if you want to confirm FR-019.

Do not paste private prompts into issues, PR bodies, or public docs.

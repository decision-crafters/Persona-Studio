# Source proposals review (007 US2, research R12; Q14)

Approving a research source into a persona's knowledge stayed off
(`SOURCE_PROPOSALS_REVIEWED = false` in `lib/server/runs/research/proposal-review.ts`) until
**Outcome** below said `passed`; it now does. A test (`tests/unit/research-proposal-review.test.ts`) ties
the literal to this record: it may be `true` only while the record says `passed`. Nothing in
the environment, the database or content can switch it on. Only a PR that links the passed
review may change it.

## Scope

**What changes when it's on:** under a finished brief, each page the brief cites is listed
as a proposed source. The owner can approve one, and it is added to the persona's knowledge
as a URL source (fetched and indexed like any URL source in 001). Rejecting needs no review
(it changes nothing lasting) and works while the gate is off.

| PR      | Part                                                                                       | Touches approval / memory / tools?         |
| ------- | ------------------------------------------------------------------------------------------ | ------------------------------------------ |
| this PR | PR5: `proposeCitedPages` in `composeBrief`, `decideSourceProposal`, the proposals on a run | **yes, knowledge approval (needs review)** |

## What the reviewer should confirm

1. **One at a time, by the owner.** Each approval is one owner action on one proposal
   (`decideSourceProposal`, owner-only). There is no bulk action, and no run, model or page
   text can approve anything (FR-008).
2. **Exactly one source per approval.** A proposal moves from `proposed` only through a
   conditional update, so concurrent approvals add one knowledge source; the others get
   `conflict` with the current status (SC-003).
3. **The usual URL checks apply.** Approval calls the existing `addUrlSource()`: the public
   HTTPS check, the workspace-host refusal and the source limits. Its errors come back
   unchanged and the proposal returns to `proposed`.
4. **No duplicates.** A page whose normalized address is already one of the persona's
   knowledge sources is shown as "already in knowledge" and can't be approved.
5. **Reject is final** for that run: it can't be approved later, and the page isn't proposed
   again.
6. **Ingestion fetches the page again,** so the knowledge version may differ from the
   research snapshot (research R12, known difference).

Threat-model rows (written in PR8, T061): RR5 (duplicate or bulk promotion).

## Record

| Field    | Value                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ                                                  |
| Reviews  | [Owner's Q14 comment review on #145](https://github.com/decision-crafters/Persona-Studio/pull/145#issuecomment-7064427493), recorded after merge |
| Findings | None. The comment accepts all six points above, as built                                                                                         |
| Outcome  | **passed**                                                                                                                                       |
| Date     | 2026-11-21                                                                                                                                       |

The review passed: the follow-up PR to #145 added the link above, set Outcome to
**passed**, and switched `SOURCE_PROPOSALS_REVIEWED` to `true` in the same change.

<!--
SYNC IMPACT REPORT
==================
Version change: 1.56.0 → 1.56.1
Bump rationale: PATCH. Entry 019's notes record T051–T058 done and T059 deferred by the
owner until after the release (#161). Status unchanged (in-progress).

Specs affected: 019
Open questions added/resolved: none

Previous revisions: 1.56.0 (2026-12-17). Before that:
Version change: 1.55.0 → 1.56.0
Bump rationale: MINOR. A new planned entry, 034 (per-tool argument limit for read tools
without a card), linking Issue #159, raised by the owner 2026-12-17; the owner chose a
per-tool control set in the app over a global limit. 034's outcome and scope are
proposed, awaiting the owner's confirmation. No other entry changes.

Specs affected: 034 (new)
Open questions added/resolved: none

Previous revisions: 1.55.0 (2026-12-17). Before that:
Version change: 1.54.0 → 1.55.0
Bump rationale: MINOR. A new planned entry, 033 (research runs work a Notion data source's rows), linking Issue #156, owner
approved 2026-12-17 via /speckit-spec-status-issues (new planned items so the follow-ups
stay visible). 033's outcome and scope are proposed, awaiting the owner's confirmation.
No other entry changes.

Specs affected: 033 (new)
Open questions added/resolved: none

Previous revisions: 1.54.0 (2026-12-17). Before that:
Version change: 1.53.0 → 1.54.0
Bump rationale: MINOR. A new planned entry, 032 (rooms show paused persona tools as paused), linking Issue #155, owner
approved 2026-12-17 via /speckit-spec-status-issues (new planned items so the follow-ups
stay visible). 032's outcome and scope are proposed, awaiting the owner's confirmation.
No other entry changes.

Specs affected: 032 (new)
Open questions added/resolved: none

Previous revisions: 1.53.0 (2026-12-17). Before that:
Version change: 1.52.0 → 1.53.0
Bump rationale: MINOR. A new planned entry, 031 (make room tool permissions findable from the approval card), linking Issue #154, owner
approved 2026-12-17 via /speckit-spec-status-issues (new planned items so the follow-ups
stay visible). 031's outcome and scope are proposed, awaiting the owner's confirmation.
No other entry changes.

Specs affected: 031 (new)
Open questions added/resolved: none

Previous revisions: 1.52.0 (2026-12-17). Before that:
Version change: 1.51.0 → 1.52.0
Bump rationale: MINOR. A new planned entry, 030 (personas propose knowledge refresh or
retirement), linking Issue #123, owner approved 2026-12-17 via /speckit-spec-status-issues.
030's outcome and scope are proposed, awaiting the owner's confirmation. No other entry
changes.

Specs affected: 030 (new)
Open questions added/resolved: none

Previous revisions: 1.51.0 (2026-12-17). Before that:
Version change: 1.50.0 → 1.51.0
Bump rationale: MINOR. A new planned entry, 029 (per-persona reasoning effort), linking
Issue #122, owner approved 2026-12-17 via /speckit-spec-status-issues. 029's outcome and
scope are proposed, awaiting the owner's confirmation. No other entry changes.

Specs affected: 029 (new)
Open questions added/resolved: none

Previous revisions: 1.50.0 (2026-12-17). Before that:
Version change: 1.49.3 → 1.50.0
Bump rationale: MINOR. A new planned entry, 028 (grounding badge counts only supporting
citations), linking Issue #121, owner approved 2026-12-17 via /speckit-spec-status-issues.
028's outcome and scope are proposed, awaiting the owner's confirmation. No other entry
changes.

Specs affected: 028 (new)
Open questions added/resolved: none

Previous revisions: 1.49.3 (2026-12-17). Before that:
Version change: 1.49.2 → 1.49.3
Bump rationale: PATCH. Entry 022's notes link Issue #118 (pre-approved lookup cards show
"write" and the internal server name; follow-up display bug), owner approved 2026-12-17
via /speckit-spec-status-issues. No status, scope or dependency changes.

Specs affected: 022 (notes)
Open questions added/resolved: none

Previous revisions: 1.49.2 (2026-12-17). Before that:
Version change: 1.49.1 → 1.49.2
Bump rationale: PATCH. Entry 022's Scope (out) records Issue #115 (say why on the
over-limit card; 022 debrief F4, recorded as open outside 022), owner approved 2026-12-17
via /speckit-spec-status-issues. Recorded out of scope, not linked. No status, dependency
or other entry changes.

Specs affected: 022 (Scope (out))
Open questions added/resolved: none

Previous revisions: 1.49.1 (2026-12-09). Before that:
Version change: 1.49.0 → 1.49.1
Bump rationale: PATCH. Status transitions and wording: C-11's proposed 027 amendment is
recorded as in force with the gate PR (027 PR4) once the owner's Q14 review of it passes
and it merges, after PR1–PR4a's reviews, SG-A1's written acceptance (#139) and the race
run on a real Postgres (T030, passed 2026-12-09; SG4 closed). Entry 027's notes record
PR3b and PR4a and the race run. No new constraint. Status unchanged (in-progress).

Specs affected: 027 (C-11, notes)
Open questions added/resolved: none

Previous revisions: 1.49.0 (2026-12-08). Before that:
Version change: 1.48.0 → 1.49.0
Bump rationale: MINOR. A constraint amendment: C-11 gains a proposed amendment for 027
(session read grants), not in force until the owner's recorded Q14 reviews of PR2a–PR3b,
written acceptance of SG-A1 and the race run on a real Postgres (027 task T044, FR-025;
recorded with 027 PR3b), as 022's was at 1.42.0. Entry 027's notes record PR2a–PR3a
merged and PR3b open. Status unchanged (in-progress).

Specs affected: 027 (C-11, notes)
Open questions added/resolved: none

Previous revisions: 1.48.0 (2026-12-07). Before that:
Version change: 1.47.1 → 1.48.0
Bump rationale: MINOR. A new decision within 027's scope, owner in chat 2026-12-06 after
CodeRabbit's review of #132: one session per run (End session during a room run ends
grants for the rest of that run, so the cap of 100 per persona, per tool holds for the
whole run). Plus a status transition: 027 specced → in-progress (PR1 merged 2026-12-07 as
#132, with the owner's Q14 review; the gate stays false).

Specs affected: 027 (status, scope, notes)
Open questions added/resolved: none

Previous revisions: 1.47.1 (2026-12-06). Before that:
Version change: 1.47.0 → 1.47.1
Bump rationale: PATCH. A status transition: 027 planned → specced, with its Spec dir
(specs/027-session-read-grants/: spec, plan, research, data model, contract, quickstart,
47 tasks; written 2026-12-06).

Specs affected: 027 (status, spec dir, notes)
Open questions added/resolved: none

Previous revisions: 1.47.0 (2026-12-06). Before that:
Version change: 1.46.0 → 1.47.0
Bump rationale: MINOR. Owner answers in chat 2026-12-06 for entry 027, which moves
needs-info → planned (outcome and scope confirmed; Q37–Q40 resolved):
Q37 resolved (room runs in scope from the start, a grant scoped to one run and one
persona); Q38 resolved: an escalating cap driven by the owner's re-grants (25 calls,
then 50, at most 100 per persona, per tool, per session; no global cap on cards for now). A material scope addition: a room has its
own session, ending after a stretch with no rounds or on End session. New open question
Q39 (a direct chat's session also ends on idle: resolved, yes) and Q40 (checks that bring
the card back before the cap: resolved, the copied-passage check adopted, the burst check
not now). 027's notes record the first
Settings → Tool approvals counts.

Specs affected: 027 (status, outcome, scope, notes)
Open questions added/resolved: Q37, Q38, Q39 and Q40 resolved (Q39 and Q40 added and resolved)

Previous revisions: 1.46.0 (2026-12-06). Before that:
Version change: 1.45.0 → 1.46.0
Bump rationale: MINOR. A new entry, 027 (approve a read tool for the rest of the session,
needs-info), owner request in chat 2026-12-06: reads may need approving once per session,
in a chat conversation or a room run, because a five-member room can produce dozens of
cards. Outcome and scope are proposed, awaiting confirmation. New open questions Q37
(room runs in scope, or chat first) and Q38 (the call cap per grant, and per persona or
per room). No other entry changes.

Specs affected: 027 (new)
Open questions added/resolved: Q37 and Q38 added

Previous revisions: 1.45.0 (2026-12-04). Before that:
Version change: 1.44.0 → 1.45.0
Bump rationale: MINOR. A new entry, 026 (multi-provider models, OpenRouter and
alternatives, needs-info), owner request 2026-12-04: get models from other providers,
benchmark across providers, and let personas in one room use different providers.
Outcome and scope are proposed, awaiting confirmation. New open questions Q33 (cost
visibility per provider), Q34 (data-handling and privacy differences), Q35 (pinning a
router's upstream for benchmark fairness) and Q36 (where new provider keys are stored).
026 depends on 024 phase 1, including the scorecard and newest-models list that landed
in 1.44.0 (#119). No other entry changes.

Specs affected: 026 (new)
Open questions added/resolved: Q33, Q34, Q35 and Q36 added

Previous revisions: 1.44.0 (2026-12-04). Before that:
Version change: 1.43.0 → 1.44.0
Bump rationale: MINOR. Material scope addition to planned entry 024, owner request
2026-12-04, after 1.43.0 landed in #117. Phase 1 gains an explicit scorecard and reports
page (how a model scored against the persona, with no headline score and no borrowed
numbers) and a list of the five newest Ollama Cloud models, so a newly listed model can
be picked and benchmarked quickly. The list is proposed to use the official public JSON
the app already fetches (`GET https://ollama.com/api/tags` in
`lib/server/settings-service.ts`), not the HTML search page. 024's governed-by line
gains 009 FR-007 and the guarded outbound path for that fetch.

Specs affected: 024 (description, outcome, scope, governed by, notes)
Open questions added/resolved: none

Previous revisions: 1.43.0 (2026-12-04). Before that:
Version change: 1.42.4 → 1.43.0
Bump rationale: MINOR. Material scope change and new open questions, owner decisions
2026-12-04. Entry 024 (benchmark suite v2): needs-info → planned, its outcome and scope
defined in two phases (phase 1 one persona with one model; phase 2 the room layer, after
020's claim ledger). 024 replaces 017: 017's eight checks are carried into 024 as its
baseline layer, and 017 is marked superseded by 024 (its status stays verified and its
history is kept; its command and Settings page stay until 024 phase 1 ships, proposed).
The owner accepted an external research report (2026-12-04) as 024's research input and
gave the go-ahead its entry required, and decided that phase 1 records an admission record
with any override reason while the hard-gate question stays open (Q31). Entry 023 (room
writes as drafts): needs-info → planned with proposed outcome and scope, awaiting the
owner's confirmation; its scope (rounds the owner starts, or runs too) is open (Q32). New
open questions Q31 and Q32. No shared-evidence-shelf entry is added; 024's notes record that
one may be proposed after phase 1.

Specs affected: 017 (superseded-by line, notes), 023 (status, outcome, scope, notes),
024 (status, description, outcome, scope, depends on, notes)
Open questions added/resolved: Q31 and Q32 added

Previous revisions: 1.42.4 (2026-12-04). Before that:
Version change: 1.42.3 → 1.42.4
Bump rationale: PATCH. Entry 022: implemented → verified, the owner's decision in chat
2026-12-04, after the debrief of 2026-12-04 (0 must-address). The owner accepted F2 (two
quickstart expectations checked by tests only, not seen live) and F3 (the post-merge Q14
review of #108, ordering noted). Verify-readiness: 40 of 40 tasks, no diagnostics,
dependencies 002, 003, 009, 012 and 021 satisfied. F4 and F5 stay open outside 022.

Specs affected: 022 (status, notes)
Open questions added/resolved: none

Previous revisions: 1.42.3 (2026-12-04). Before that:
Version change: 1.42.2 → 1.42.3
Bump rationale: PATCH. Wording only, entry 022: debrief 2026-12-04 finding F1
(roadmap-stale), accepted by the owner 2026-12-04. Scope (in) named the switch "Read tools
without a card in this room"; what was built is the Turn on / Turn off switch in the "Tool
permissions in this room" section. The old name is struck through. Notes record the
debrief. Status unchanged (implemented).

Specs affected: 022 (Scope (in) wording, notes)
Open questions added/resolved: none

Previous revisions: 1.42.2 (2026-12-04). Before that:
Version change: 1.42.1 → 1.42.2
Bump rationale: PATCH. Entry 022: in-progress → implemented (owner approved 2026-12-04):
all 40 tasks done, the gate opened by #108 (merged 2026-12-03; the owner's Q14 review of
#108 came after the merge), T026 passed on a real Postgres, T040 recorded (#111). An
already-recorded decision took effect, as for 012 at 1.15.7: C-11's amendment for 022 is
in force since #108; the "proposed, not yet in force" wording is struck through. 022 notes
record #107–#111 and the two quickstart expectations not observed live. Not verified: a
`/speckit-roadmap-debrief` comes first.

Specs affected: 022 (status, governed-by, notes); C-11
Open questions added/resolved: none

Previous revisions: 1.42.1 (2026-12-03). Before that:
Version change: 1.42.0 → 1.42.1
Bump rationale: PATCH. Maintenance refresh, owner approved 2026-12-03: 020 notes record
that Issue #25 closed 2026-12-02 and shipped as 021 (recorded verified), next task T002,
and that 020's early PRs overlap 022 PR4's room files; 022 notes record PR3 (#105) merged
2026-12-03 and what remains before PR4 opens the gate; 001 notes link Issue #100; 021
description uses the standard Issue #25 link. No status changes.

Specs affected: 001, 020, 021, 022
Open questions added/resolved: none

Previous revisions: 1.42.0 (2026-12-03). Before that:
Version change: 1.41.2 → 1.42.0
Bump rationale: MINOR. A constraint amendment: C-11 gains a proposed amendment for 022
(room read pre-approval), not in force until the owner's recorded Q14 review of PR2 and PR3
and written acceptance of RP-A1 (022 task T037, FR-020; recorded with 022 PR3 after the
owner asked to proceed once #104 merged, 2026-12-03). Entry 022's notes record PR1 and PR2
merged and PR3's contents. Status unchanged (in-progress).

Specs affected: 022 (C-11)
Open questions added/resolved: none

Previous revisions: 1.41.2 (2026-12-03). Before that:
Version change: 1.41.1 → 1.41.2
Bump rationale: PATCH. Entry 022 only, owner approved 2026-12-03: Scope (in) names the "Tool
permissions in this room" section (spec US3-5, FR-023), which the owner asked for on
2026-12-02 and tasks T028 and T030 already build, so the scope is recorded, not widened
(debrief F3). Notes record the owner's answers to U1, A1 and I1. Status unchanged.

Specs affected: 022
Open questions added/resolved: none (022's U1, A1 and I1 were spec questions, answered in its
Clarifications)

Previous revisions: 1.41.1 (2026-12-02). Before that:
Version change: 1.41.0 → 1.41.1
Bump rationale: PATCH. Entry 025 only: 011 dropped from its dependencies (#19 (c) reuses
011's existing Save to Artifacts action), owner approved 2026-12-02. No other changes.

Specs affected: 025
Open questions added/resolved: none

Previous revisions: 1.41.0 (2026-12-02). Before that:
Version change: 1.40.6 → 1.41.0
Bump rationale: MINOR. A new entry, 025 (studio follow-ups from the 2026-11-28 room test,
needs-info), linking Issues #17, #19 and #20, owner approved 2026-12-02 via
/speckit-spec-status-issues. No other entry changes.

Specs affected: 025 (new)
Open questions added/resolved: none (025's open points are in its entry)

Previous revisions: 1.40.6 (2026-12-02). Before that:
Version change: 1.40.5 → 1.40.6
Bump rationale: PATCH. Entry 024 notes only: links Issue #33 (SC-003 for advice
questions), owner approved 2026-12-02 via /speckit-spec-status-issues. No status, scope or
dependency changes.

Specs affected: 024
Open questions added/resolved: none

Previous revisions: 1.40.5 (2026-12-02). Before that:
Version change: 1.40.4 → 1.40.5
Bump rationale: PATCH. Entry 024 notes only: links Issues #13 and #14 (current-suite bugs),
owner approved 2026-12-02 via /speckit-spec-status-issues. No status, scope or dependency
changes.

Specs affected: 024
Open questions added/resolved: none

Previous revisions: 1.40.4 (2026-12-02). Before that:
Version change: 1.40.3 → 1.40.4
Bump rationale: PATCH. Entry 016 notes only: links Issue #5 (legacy #188), owner approved
2026-12-02 via /speckit-spec-status-issues. No status, scope or dependency changes.

Specs affected: 016
Open questions added/resolved: none

Previous revisions: 1.40.3 (2026-12-02). Before that:
Version change: 1.40.2 → 1.40.3
Bump rationale: PATCH. Entry 015 notes only: links Issues #6–#11 as follow-ups from the
owner's visual pass (2026-11-28), owner approved 2026-12-02 via
/speckit-spec-status-issues. No status, scope or dependency changes.

Specs affected: 015
Open questions added/resolved: none

Previous revisions: 1.40.2 (2026-12-02). Before that:
Version change: 1.40.1 → 1.40.2
Bump rationale: PATCH. Entry 024 widened from "Room benchmark" to "Benchmark suite v2",
linking Issues #86, #88 and #89 beside #87, owner approved 2026-12-02 via
/speckit-spec-status-issues. Status stays needs-info; no other entry changes.

Specs affected: 024
Open questions added/resolved: none (024's open points are in its entry)

Previous revisions: 1.40.1 (2026-12-02). Before that:
Version change: 1.40.0 → 1.40.1
Bump rationale: PATCH. Entry 020 wording only: its description's "(#26)" now reads
"(Issue #26)", linking the issue, owner approved 2026-12-02 via
/speckit-spec-status-issues. No status, scope or dependency changes.

Specs affected: 020
Open questions added/resolved: none

Previous revisions: 1.40.0 (2026-12-02). Before that:
Version change: 1.39.2 → 1.40.0
Bump rationale: MINOR. A new entry, 024 (room benchmark, needs-info), for Issue #87,
owner approved 2026-12-02 via /speckit-spec-status-issues (room stability focus). No other
entry changes.

Specs affected: 024 (new)
Open questions added/resolved: none (024's open points are in its entry)

Previous revisions: 1.39.2 (2026-12-02). Before that:
Version change: 1.39.1 → 1.39.2
Bump rationale: PATCH. Entry 022 notes only: links Issue #83 (room replies stop without a
cause), owner approved 2026-12-02 via /speckit-spec-status-issues (room stability focus).
No status, scope or dependency changes.

Specs affected: 022
Open questions added/resolved: none

Previous revisions: 1.39.1 (2026-12-02). Before that:
Version change: 1.39.0 → 1.39.1
Bump rationale: PATCH. Entry 022 only: specced → in-progress (C-07: spec, plan and tasks on
main), owner approved 2026-12-02 after its PR1 debrief (finding F2). Clarifications #91,
plan and tasks #92, PR1 #93. Nothing else changes.

Specs affected: 022
Open questions added/resolved: none

Previous revisions: 1.39.0 (2026-12-02). Before that:
Version change: 1.38.1 → 1.39.0
Bump rationale: MINOR. Entry 022: needs-info → specced, its outcome and scope defined from
the owner's answers (2026-12-01, and 2026-12-02 after the DC check: 8 a round and 4 a
reply, one switch per room). A new entry, 023 (room writes as drafts, needs-info), owner
approved 2026-12-02. No other entry changes.

Specs affected: 022, 023 (new)
Open questions added/resolved: none (023's open points are in its entry)

Previous revisions: 1.38.1 (2026-12-02). Before that:
Version change: 1.38.0 → 1.38.1
Bump rationale: PATCH. Entry 021 only: implemented → verified, owner approved 2026-12-02
after /speckit-spec-status-verify-readiness (record consistent), with a caveat in its notes:
the live correction its debrief asked for wasn't seen. Nothing else changes.

Specs affected: 021
Open questions added/resolved: none

Previous revisions: 1.38.0 (2026-12-01). Before that:
Version change: 1.37.2 → 1.38.0
Bump rationale: MINOR. A new entry, 022 (read tools without a card in rooms, needs-info),
owner approved 2026-12-01 after /speckit-spec-status-reconcile: its draft spec (#74) had
no entry. Its scope, independent rounds or room runs, is the owner's open decision.

Specs affected: 022 (new)
Open questions added/resolved: none (022's scope is recorded in its entry)

Previous revisions: 1.37.2 (2026-12-01). Before that:
Version change: 1.37.1 → 1.37.2
Bump rationale: PATCH. Entry 021 only, owner approved 2026-12-01 after its debrief
(specs/021-mandatory-uptake/roadmap-reviews/): in-progress → implemented, **not verified**,
and wording that says what was decided and built (D1–D4). Nothing else changes.

Specs affected: 021
Open questions added/resolved: none

Previous revisions: 1.37.1 (2026-11-30). Before that:
Version change: 1.37.0 → 1.37.1
Bump rationale: PATCH. One status transition, owner approved 2026-11-30 (spec-status
reconcile): 021 specced → in-progress. PR1 (T002–T008) is merged (#51).

Specs affected: 021
Open questions added/resolved: none

Previous revisions: 1.37.0 (2026-11-30). Before that:
Version change: 1.36.0 → 1.37.0
Bump rationale: MINOR. A new spec entry (021, mandatory uptake, specced), owner approved
2026-11-30, and 020 now depends on it.

Specs affected: 021 (new), 020 (Depends on)
Open questions added/resolved: none

Previous revisions: 1.36.0 (2026-11-30). Before that:
Version change: 1.35.2 → 1.36.0
Bump rationale: MINOR. A new spec entry (020, room conversation mechanics, specced), owner
approved 2026-11-30. Its spec merged in #28 without a roadmap entry.

Specs affected: 020 (new)
Open questions added/resolved: none

Previous revisions: 1.35.2 (2026-11-30). Before that:
Version change: 1.35.1 → 1.35.2
Bump rationale: PATCH. A status change from /speckit-spec-status-reconcile (owner approved,
2026-11-30): 018 specced → in-progress. 10 of 15 tasks were already done (#2, 2026-11-28).

Specs affected: 018 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.35.1 (2026-11-29). Before that:
Version change: 1.35.0 → 1.35.1
Bump rationale: PATCH. A status change: 019 specced → in-progress (PR1, T001–T014). 019's
notes record https only and the build order (brief 2026-11-29, F1 and F2).

Specs affected: 019 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.35.0 (2026-11-29). Before that:
Version change: 1.34.0 → 1.35.0
Bump rationale: MINOR. A new spec entry (019, owner account recovery, specced). It takes
password-reset email out of R15 as a separate, narrow need; R15 is otherwise unchanged.

Specs affected: 019 (new); R15 (pointer to 019)
Open questions added/resolved: none (Q16 and Q17 stay open)

Previous revisions: 1.34.0 (2026-11-28). Before that:
Version change: 1.33.0 → 1.34.0
Bump rationale: MINOR. A new spec entry (018, one-click deploy, specced), carrying R12's
001 T115 and SC-011.

Specs affected: 018 (new); R12 (T115, SC-011 carried by 018)
Open questions added/resolved: none

Previous revisions: 1.33.0 (2026-11-28). Before that:
Version change: 1.32.17 → 1.33.0
Bump rationale: MINOR. A decision change: Q10's mechanics are revised (owner, 2026-11-28).
The public repository is a new repository built from the rewritten history; the original
is renamed `Persona-Studio-Legacy` and stays private. R12's progress records the audit, the
rewrite and the passing release gate. No spec status change.

Changes this revision:
  - Q10: revised 2026-11-28 (new repository; why: GitHub PR refs keep old commits).
  - R12: progress 2026-11-28 (steps 1–5 done; the visibility change remains).

Specs affected: R12 (Progress), Q10
Open questions added/resolved: none

Previous revisions: 1.32.17 (2026-11-28). Before that:
Version change: 1.32.16 → 1.32.17
Bump rationale: PATCH. A status change: 016 in-progress → implemented (PR2 #259, PR3 #260,
PR4 #261). 016's scope wording is corrected (scripted demo model; its own counters table),
with the old wording struck through, not removed.

Specs affected: 016 (status, Scope (in), Notes)
Open questions added/resolved: none

Previous revisions: 1.32.16 (2026-11-28). Before that:
Version change: 1.32.15 → 1.32.16
Bump rationale: PATCH. A status change: 017 implemented → verified (quickstart B1 live
on the deployed studio; the owner decided the deployed-site pass counts).

Specs affected: 017 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.32.15 (2026-11-28). Before that:
Version change: 1.32.14 → 1.32.15
Bump rationale: PATCH. A status change: 016 specced → in-progress (tasks #250, PR1).

Specs affected: 016 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.32.14 (2026-11-28). Before that:
Version change: 1.32.13 → 1.32.14
Bump rationale: PATCH. A status change: 015 in-progress → implemented (PR5 #247, PR6
#248); 016's hold is lifted.

Specs affected: 015 (status, Notes), 016 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.13 (2026-11-26). Before that:
Version change: 1.32.12 → 1.32.13
Bump rationale: PATCH. Wording: 015's notes record PR4 (friendly names, details views).

Specs affected: 015 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.12 (2026-11-26). Before that:
Version change: 1.32.11 → 1.32.12
Bump rationale: PATCH. Wording: 015's notes record PR3 (one accent, one creation path).

Specs affected: 015 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.11 (2026-11-25). Before that:
Version change: 1.32.10 → 1.32.11
Bump rationale: PATCH. Wording: 015's notes record PR2 (the audit and tokenising).

Specs affected: 015 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.10 (2026-11-25). Before that:
Version change: 1.32.9 → 1.32.10
Bump rationale: PATCH. A status change: 015 specced → in-progress (PR1, T001–T020).

Specs affected: 015 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.32.9 (2026-11-25). Before that:
Version change: 1.32.8 → 1.32.9
Bump rationale: PATCH. Wording: 015's notes record its tasks (2026-11-25).

Specs affected: 015 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.8 (2026-11-25). Before that:
Version change: 1.32.7 → 1.32.8
Bump rationale: PATCH. Wording: 015's notes record its plan (2026-11-25).

Specs affected: 015 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.7 (2026-11-25). Before that:
Version change: 1.32.6 → 1.32.7
Bump rationale: PATCH. Q30 resolved (adopt DESIGN.md); 015 planned → specced; 016 on
hold until the 015 fixes (owner, 2026-11-25).

Specs affected: 015 (status, Notes, Spec dir), 016 (Notes)
Open questions added/resolved: Q30 resolved

Previous revisions: 1.32.6 (2026-11-25). Before that:
Version change: 1.32.5 → 1.32.6
Bump rationale: PATCH. Wording: 016's notes record its plan (2026-11-25). No status
change (016 stays specced).

Specs affected: 016 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.5 (2026-11-25). Before that:
Version change: 1.32.4 → 1.32.5
Bump rationale: PATCH. Wording: 016's notes record the five clarify answers
(2026-11-25). No status change (016 stays specced).

Specs affected: 016 (Notes)
Open questions added/resolved: none

Previous revisions: 1.32.4 (2026-11-26). Before that:
Version change: 1.32.3 → 1.32.4
Bump rationale: PATCH. A status change: 017 in-progress → implemented (all 36 tasks,
PR1–PR4 merged), with its debrief (2026-11-26). Also removes a stray text fragment from
017's notes.

Specs affected: 017 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.32.3 (2026-11-25). Before that:
Version change: 1.32.2 → 1.32.3
Bump rationale: PATCH. A status change (003 implemented → verified), owner
approved 2026-11-25, after the follow-up debrief and passing manual checks.

Changes this revision:
  - 003: implemented → verified (owner, 2026-11-25). verify-readiness consistent
    (39/39 tasks; 002, 007 and 012 satisfied). Manual quickstart checks V6, V11
    and V12 passed on main 8006993 (4:06–4:17 PM ET). #202 closed after the
    rerun. The Nov 23 debrief's F1–F3 were already applied; F4 is resolved; Q23
    (F5) stays open and does not block verified.
  - 014 Notes: 003's sequencing prerequisite is now met at verified (1.32.3).
    The earlier "short of verified" clause is struck through.

Specs affected: 003 (status, Notes), 014 (Notes)
Open questions added/resolved: none (Q23 remains open)

Previous revisions: 1.32.2 (2026-11-25). Before that:
Version change: 1.32.1 → 1.32.2
Bump rationale: PATCH. A status change from /speckit-spec-status-reconcile (owner
approved, 2026-11-25): 011 specced → in-progress. 45 of 58 tasks were already done.

Specs affected: 011 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.32.1 (2026-11-25). Before that:
Version change: 1.32.0 → 1.32.1
Bump rationale: PATCH. A status change: 017 specced → in-progress (PR1, the suite and
the command).

Specs affected: 017 (status, Notes)
Open questions added/resolved: none

Previous revisions: 1.32.0 (2026-11-25). Before that:
Version change: 1.31.0 → 1.32.0
Bump rationale: MINOR. A new spec entry (017, model benchmarks, specced), owner request on
2026-11-25.

Changes this revision:
  - Added 017 — Model benchmarks [status: specced], spec dir specs/017-model-benchmarks/.

Specs affected: 017 (new)
Open questions added/resolved: none

Previous revisions: 1.31.0 (2026-11-25). Before that:
Version change: 1.30.0 → 1.31.0
Bump rationale: MINOR. A new spec entry (016, landing demo, specced) that carries R12's
landing demo into its own spec, as the owner decided on 2026-11-25.

Changes this revision:
  - Added 016 — Landing demo [status: specced], spec dir specs/016-landing-demo/.
  - R12: the landing demo is now specified in 016 (#219 shipped the hero screenshot).

Specs affected: 016 (new), R12 (Notes)
Open questions added/resolved: none

Previous revisions: 1.30.0 (2026-11-25). Before that:
Version change: 1.29.0 → 1.30.0
Bump rationale: MINOR. A decision change: the owner lifted Q10's interim "keep it
private" on 2026-11-25 and started the path to the public release (R12). Q10's release
mechanics are unchanged. No spec status change.

Changes this revision:
  - Q10: the interim deferral is lifted; the release path and its order are recorded.
  - R12: the 2026-11-25 progress note, with the order of the remaining steps.
  - 015 Notes: #187 (landing links and claims) is handled in the release path.

Specs affected: 015 (Notes); R12, Q10
Open questions added/resolved: none

Previous revisions: 1.29.0 (2026-11-24). Before that:
Version change: 1.28.1 → 1.29.0
Bump rationale: MINOR. A new planned spec (015, design polish) and a new Open Question
(Q30, adopting DESIGN.md), from triaging the open GitHub issues on 2026-11-24 with the
Bug Triage Workflow extension (spec-kit-core, installed with the owner's approval). No
status change.

Changes this revision:
  - 003 Notes: the manual checks (V6, V11, V12; F4) ran 2026-11-24 and found #202 (a run
    stays stuck after a restart; V11 fails), #203 (round label total) and #205 (focus
    after Start/Stop). Verified waits on fixing them and re-running V6, V11 and V12.
    Assessments are in .specify/bugs/.
  - 002 Notes: #204, outcome drafts fail silently on providers whose JSON mode needs
    "json" in the prompt (affects 002 drafts and 003 run drafts).
  - Added 015 — Design polish [status: planned]: GitHub issues #187–#196 from the
    2026-11-22 design review.
  - Q30 added: adopt DESIGN.md as the design-system source of truth (#195)?

Specs affected: 002 (Notes), 003 (Notes), 015 (new)
Open questions added/resolved: Q30 added

Previous revisions: 1.28.1 (2026-11-23). Before that:
Version change: 1.28.0 → 1.28.1
Bump rationale: PATCH. Wording clarifications on 003 from its debrief (#200); no status
change, no new planned spec, constraint or Open Question.

Changes this revision:
  - 003 Scope (in): rounds are planned by the run (independent first, then in turn) with
    the room's facilitator, not by the room's style setting (F1); the limits are rounds,
    time and tokens, with no separate step limit (F2). Superseded words are struck through.
  - 003 Notes: the debrief recorded; run pre-approvals (FR-009) aren't built (F3); F4 (the
    manual quickstart steps) and F5 (Q23) await the owner.

Specs affected: 003 (Scope (in), Notes)
Open questions added/resolved: none

Previous revisions: 1.28.0 (2026-11-22). Before that:
Version change: 1.27.1 → 1.28.0
Bump rationale: MINOR. A new planned spec (014, recorded as specced with its spec
dir) and Open Questions Q24–Q29, which the owner resolved the same day by
confirming every recommended default. No status or decision change on existing
entries.

Changes this revision:
  - Added spec 014 — Persona generator [status: specced] (owner, 2026-11-22): the
    owner starts from a prompt, or pastes a prompt they already have; a preinstalled
    Persona workshop room (002 and 003) with a builder and creative helpers
    (spark, reality check, consistency; synthetic names) interviews in rounds until
    members and the owner accept, with a round limit; the draft is shown on an
    approval card and nothing is saved until the owner approves a valid draft
    (parse succeeds, nothing listed as unsupported); approve creates a normal
    private persona from the existing structured fields, with overflow into
    knowledge files and no new instructions field; the generator prompt also works
    standalone without the room. Spec dir specs/014-persona-generator/ (spec, plan,
    research, data model, contracts, quickstart, tasks). Owner decisions
    2026-11-22, confirming every recommended default: Q24 default 6 rounds (range
    1–20, same as 003; the owner may change the limit for a given workshop); Q25
    at the limit, show the draft with disagreements and let the owner approve a
    valid one, decline, or start again; Q26 four synthetic seed personas
    (Workshop Builder, Spark, Ground, Continuity) and a Persona workshop
    template, seeded on first use, resettable; Q27 knowledge files on the same
    card; Q28 create-only, version origin `generator`; Q29 workshop tools limited
    to votes, `propose_persona`, and 003's `report_goal_met` unless the owner
    later enables others.
  - Open Questions Q24–Q29 added and resolved 2026-11-22 (owner), confirming
    every recommended default, as recorded above.

Specs affected: 014 (new); numbering note on the private-phase order paragraph
Open questions added/resolved: Q24, Q25, Q26, Q27, Q28, Q29 added and resolved

Previous revisions: 1.27.1 (2026-11-22). Before that:
Version change: 1.27.0 → 1.27.1
Bump rationale: PATCH. Wording/clarification only: 008 stays specced (plan and tasks
are now written; implementation has not started, so this is not in-progress). No new
planned spec, constraint, or Open Question. Recommended implementation defaults
(PQ1–PQ11) live in the 008 plan for review on the docs PR, not as roadmap questions.

Changes this revision:
  - 008 notes: plan, research, data model, contracts, quickstart, Q14 review
    checklists, and 63 tasks in 7 PR slices are recorded; the 011 book_chapter hook
    is noted as present on main since #186; 012 scheduled drafting is noted as out
    of scope for v1. Status remains specced.

Specs affected: 008 (notes)
Open questions added/resolved: none

Previous revisions: 1.27.0 (2026-11-22). Before that:
Version change: 1.26.3 → 1.27.0
Bump rationale: MINOR. A new Open Question (Q23, the reply limit for room runs), with a
status transition (003 specced → implemented). No new planned spec or constraint.

Changes this revision:
  - 003: specced → implemented (owner, 2026-11-22). All 39 tasks done across #163–#184;
    Q14 reviews passed (#173, #175) and both gates are on; RN1–RN8 closed with removal
    checks. Notes list the plan changes and the three quickstart steps left for a live
    check (V6, V11, V12).
  - Q23 added: whether a room run's turns count against the chat reply limit.

Specs affected: 003 (status, Notes)
Open questions added/resolved: Q23 added

Previous revisions: 1.26.3 (2026-11-21). Before that:
Version change: 1.26.2 → 1.26.3
Bump rationale: PATCH. Wording/clarification only: 013's Depends on field is restored
to a comma-separated list of item IDs so `spec status` can parse it
(SS_DEPENDENCY_MALFORMED). No new planned spec, constraint, or Open Question.

Changes this revision:
  - 013: Depends on is now `001, 009 (security).` The 011/Q19 sentence (chat delivery
    does not hard-depend on 011; the reserved skill_run hook is used only on an
    explicit save) is moved into 013 Notes.

Specs affected: 013 (Depends on, Notes)
Open questions added/resolved: none

Previous revisions: 1.26.2 (2026-11-21). Before that:
Version change: 1.26.1 → 1.26.2
Bump rationale: PATCH. A status transition (013 planned → specced) with its spec dir
and owner decisions recorded when the spec was written; no new planned spec, constraint,
or Open Question. Q18–Q22 and the failed-run issue-filing path are marked resolved.

Changes this revision:
  - 013: planned → specced; spec dir specs/013-persona-skills/ (spec, plan, research, data
    model, contracts, quickstart, tasks) and docs PR #168. Owner decisions 2026-11-21,
    confirming every recommended default: Q18 Vercel Sandbox (deny-all, persistent false,
    destroyed after each run); Q19 files always return to chat and are persisted as 011
    artifacts only via propose_artifact or "Save to Artifacts" with origin skill_run
    (no auto-capture); Q20 network off unless the skill declares hosts and the owner
    approves that exact allow-list (default deny-all including DNS); Q21 skill runs
    cannot call persona tools in v1; Q22 Option A (Persona Studio drives; the sandbox
    only executes commands; a harness backend is deferred); failed-run issues are filed
    through a connected GitHub write tool source, recognized by tool names, behind an
    approval card, prepare/confirm at-most-once, with no token in the sandbox.
  - Q18, Q19, Q20, Q21, Q22: resolved 2026-11-21 (owner), as recorded above.
  - 011 notes: Q19 pointer updated from open to resolved.

Specs affected: 013 (status, spec dir, notes); 011 (Q19 pointer); Open Questions Q18–Q22
Open questions added/resolved: Q18, Q19, Q20, Q21, Q22 resolved

Previous revisions: 1.26.1 (2026-11-21). Before that:
Version change: 1.26.0 → 1.26.1
Bump rationale: PATCH. A status transition (011 planned → specced) with its spec dir
and owner decisions recorded when the spec was written; no new planned spec, constraint,
or Open Question. Q19 stays open.

Changes this revision:
  - 011: planned → specced; spec dir specs/011-artifacts/ (spec, plan, research, data
    model, contracts, quickstart, tasks) and docs PR #165. Owner decisions 2026-11-21
    recorded in the spec: in-app text edits always create a new immutable version; files
    enter Artifacts only through the product's own proposal tools or an explicit "Save
    to Artifacts" action (no automatic capture of other write-tool outputs); Save to
    Notion for PDF or other binary artifacts creates a summary-and-metadata page, not
    the file itself, still behind the approval card; only a Notion tool source attached
    to that persona can be a target; deleting a research run keeps the brief artifact
    and its citations (the run link is cleared); v1 stores, previews and downloads
    existing PDFs and does not generate them. A reserved skill_run artifact origin and
    nullable skill metadata leave room for 013 (Q19).
  - Q19: still open; 011 reserves the skill_run origin and skill metadata for it.
    013 notes cross-reference the same.

Specs affected: 011 (status, spec dir, notes); 013 and Q19 (pointer only)
Open questions added/resolved: none

Previous revisions: 1.26.0 (2026-11-21). Before that:
Version change: 1.25.2 → 1.26.0
Bump rationale: MINOR. A new planned spec (013) and new Open Questions; no status
or decision change on existing entries.

Changes this revision:
  - Added spec 013 — Persona skills with sandboxed execution [status: planned]
    (owner, 2026-11-21): owners install skills in the Agent Skills format
    (agentskills.io), attach them to personas, and scripts run in a hosted, isolated
    sandbox started from the web app. Conformance with the Agent Skills specification
    is in scope (owner, 2026-11-21). Test skills recorded (AnimSpec, then xlsx and docx
    from anthropics/skills); draft GitHub issues for failed runs, filed behind the
    approval card, added to scope (owner, 2026-11-21).
  - Open Questions Q18–Q22 added (sandbox provider; whether output files are 011
    artifacts; network access in v1; whether skills can call persona tools; who drives a skill run).
  - Sequencing note: 013 is now assigned; it is not inserted into the private-phase
    order. R15 still has no spec number.

Specs affected: 013 (new roadmap entry); R15 (numbering note only)
Open questions added/resolved: Q18, Q19, Q20, Q21, Q22 added

Previous revisions: 1.25.2 (2026-11-21). Before that:
Version change: 1.25.1 → 1.25.2
Bump rationale: PATCH. A status transition (007 implemented → verified); no scope or
decision change.

Changes this revision:
  - 007: implemented → verified (owner, 2026-11-21), after verify-readiness found the
    record consistent and the debrief's findings F1–F5 were resolved (#159, #160, #161).
    003 and 008 no longer wait on 007.

Specs affected: 007 (roadmap entry only)
Open questions added/resolved: none

Previous revisions: 1.25.1 (2026-11-21). Before that:
Version change: 1.25.0 → 1.25.1
Bump rationale: PATCH. Clarifying notes from the 007 debrief (F3, F5; owner decisions
2026-11-21); no status, scope or decision change.

Changes this revision:
  - C-10: note that 007 doesn't use approval pauses (its tools run under run grants) and
    that 003 is the first to deliver them (debrief F5).
  - 007: a note recording the debrief and how each finding was resolved (F1, F2 in 1.25.0;
    F4 live checks passed; F3 SC-002 amended in the spec; F5 as above).

Specs affected: 007 (roadmap entry), C-10
Open questions added/resolved: none

Previous revisions: 1.25.0 (2026-11-21). Before that:
Version change: 1.24.1 → 1.25.0
Bump rationale: MINOR. A constraint amendment (C-11, research run grants) and a scope
clarification on 007, from the 007 debrief (F1, F2; owner approved 2026-11-21). No status
change.

Changes this revision:
  - C-11: amendment recording the research run grants (search tool, fallback reader,
    source finder) the owner accepted in Q14 reviews #133, #154 and #155. The behaviour
    shipped with those reviews; the constraint text hadn't been updated (debrief F1).
  - 007: Governed by adds C-11; scope (in) names the optional source finder and fallback
    reader (US5), each behind its own run grant (debrief F2).

Specs affected: 007 (roadmap entry), C-11
Open questions added/resolved: none

Previous revisions: 1.24.1 (2026-11-21). Before that:
Version change: 1.24.0 → 1.24.1
Bump rationale: PATCH. A status transition (007 in-progress → implemented); no scope or
decision change.

Changes this revision:
  - 007: in-progress → implemented (owner, 2026-11-21, after #156 merged). 73/74 tasks;
    T073 (the source-finder browser test) waits on the owner's Q14 review of #155, so
    spec status reports one unchecked task until then. Not verified: the reader and finder
    grant reviews (#154, #155), T073, live V11/V12, the debrief and verify-readiness come
    first.

Specs affected: 007 (roadmap entry only)
Open questions added/resolved: none

Previous revisions: 1.24.0 (2026-11-19). Before that:
Version change: 1.23.0 → 1.24.0
Bump rationale: MINOR. Material scope changes to two entries (owner, 2026-11-19).

Changes this revision:
  - 007 scope (in): save a research brief to Google Drive through 006's Save to Drive,
    a write behind the approval card (C-11). 006 already refuses origin 'brief' with
    "comes with research runs (007)"; 007 turns it on.
  - 007 scope (out): saving to Notion, which goes to 011.
  - 011 scope (in): save an artifact (research brief, book chapter) to a connected Notion
    tool source, a write behind the approval card (C-11).

Specs affected: 007, 011 (roadmap entries only)
Open questions added/resolved: none

Previous revisions: 1.23.0 (2026-11-19). Before that:
Version change: 1.22.0 → 1.23.0
Bump rationale: MINOR. Two items recorded verified by the owner (002, 006), and an owner
scope decision (006 spreadsheets become a follow-up).

Changes this revision:
  - 002: implemented → verified (owner, 2026-11-19). Q14 for #119 (outcomes) is the
    owner's recorded comment on #119 (2026-11-19). 51/51 tasks, 001 verified, no
    diagnostics. Optional follow-up: a short room pass with a live model.
  - 006: implemented → verified (owner, 2026-11-19). 65/65 tasks, 001 and 010 verified,
    no diagnostics. Spreadsheets (indexing Sheets, saving a reply as a Sheet) become a
    follow-up under 006. Optional follow-up: the unreproduced report of a Drive source
    that disappeared before sign-in.

Specs affected: 002, 006 (roadmap entries only)
Open questions added/resolved: none

Previous revisions: 1.22.0 (2026-11-19). Before that:
Version change: 1.21.5 → 1.22.0
Bump rationale: MINOR. Two open questions resolved by the owner (Q1, Q2) and entry 003
defined (outcome, scope, governing constraints) and moved undecided → specced.

Changes this revision:
  - Q1 resolved (owner, 2026-11-19): 003 is next after 002.
  - Q2 resolved (owner, 2026-11-19): an approval pauses the whole run, with a deadline, in
    the Runs inbox; nothing continues until the owner decides, nothing runs after the
    deadline.
  - 003: undecided → specced (spec dir specs/003-persona-runs/). Owner decisions 2026-11-19: a run is a room working on a goal
    without the owner (not a handoff chain); it starts on demand or from a schedule (012);
    it ends in the room's outcome flow (002).

Specs affected: 003 (roadmap entry only)
Open questions added/resolved: Q1, Q2 resolved

Previous revisions: 1.21.5 (2026-11-19) 006 implemented. Before that:
Version change: 1.21.4 → 1.21.5
Bump rationale: PATCH. A status transition (006 in-progress → implemented); no scope or
decision change.

Changes this revision:
  - 006: in-progress → implemented. The owner's live check ran on 2026-11-19 with the
    Workspace Developer Preview: L1–L8 and L10 pass (L6 after the trash fix in #123), L9
    recorded (spreadsheets stay off: no CSV path yet). All 65 tasks are checked.

Specs affected: 006 (roadmap entry only)
Open questions added/resolved: none

Previous revisions: 1.21.4 (2026-11-19) 010 deployment-wide OAuth client. Before that:
Version change: 1.21.3 → 1.21.4
Bump rationale: PATCH. An owner decision within 010's scope (a deployment-wide OAuth
client), recorded as a follow-up; Q12 still holds (nothing provider-specific in code).

Changes this revision:
  - 010: follow-up (owner, 2026-11-19): a deployment can set one OAuth client for a sign-in
    server that doesn't let apps register themselves (`TOOL_OAUTH_CLIENT_ISSUER`, `_ID`,
    `_SECRET`), so owners never see the client form for it. Generic by issuer, so Q12
    holds; the values live only in the deployment's environment (R13, C-13).

Specs affected: 010 (roadmap entry only), 006 (its Drive sign-in uses it)
Open questions added/resolved: none

Previous revisions: 1.21.3 (2026-11-19) 002 implemented. Before that:
Version change: 1.21.2 → 1.21.3
Bump rationale: PATCH. A status transition (002 in-progress → implemented) and progress
notes; no scope or decision change.

Changes this revision:
  - 002: in-progress → implemented. PR3b (#116, #117: the room UI), PR4 (#118: facilitator),
    PR5 (#119: outcomes, revisions, HOLD), PR6a (#120: rename, members, delete) and PR6b
    (threat rows RM1–RM8 with removal checks, docs, quickstart record) complete the tasks
    (51 of 51). **Q14:** the owner's review of #119 (outcomes) is pending; 002 is not
    proposed verified until it is recorded.

Specs affected: 002 (roadmap entry only)
Open questions added/resolved: none

Previous revisions: 1.21.2 (2026-11-18) 002 in-progress. Before that:
Version change: 1.21.1 → 1.21.2
Bump rationale: PATCH. A status transition (002 specced → in-progress) and progress notes;
no scope or decision change.

Changes this revision:
  - 002: specced → in-progress (implementation started).
  - 002: PR1 (#112, turn core), PR2 (#113, #114: schema, room service, list and create,
    Rooms setting) and PR3a (#115: rounds, turns, round styles, discuss, per-member
    approvals) merged. PR3 was split into PR3a (server) and PR3b (UI). **Q14:** the
    owner's post-merge review of #115 is a recorded comment on #115 itself
    (2026-11-18), naming its approval behaviour.

Specs affected: 002 (roadmap entry only)
Open questions added/resolved: none

Previous revisions: 1.21.1 (2026-11-17) 002 specced. Before that:
Version change: 1.21.0 → 1.21.1
Bump rationale: PATCH. A status transition (002 planned → specced) with its spec dir, and
progress notes; no decision reversed, no scope change beyond what the owner decided for the
002 spec (round styles, recorded in the spec's Clarifications).

Changes this revision:
  - 002: planned → specced; spec dir specs/002-rooms/ (spec, plan, research, data model,
    contracts, quickstart, tasks). Owner decisions 2026-11-17 recorded in the spec: every
    member replies unless the owner names members; a facilitator speaks first and last; a
    model never decides who speaks; rooms support two round styles (independent, the
    default, and in turn) plus an owner-started discuss round; an owner may edit a draft
    outcome before accepting it; HOLD is judged from the independent replies.
  - Private-phase order: item (2), the memory-proposal concurrent-call gap, is done (#110,
    threat row I9, the owner's Q14 review on #110).
  - 007: PR0 (#109) records the T001 spike (GO with conditions); the two required upgrades
    landed in #107; 007 stays paused behind 002.

Specs affected: 002 (status, spec dir), 007 (notes only).
Open questions added/resolved: none

Previous revisions: 1.21.0 (2026-11-17) private-phase order, Rooms next. Before that:
Version change: 1.20.2 → 1.21.0
Bump rationale: MINOR. A new owner sequencing decision for the private phase (002/R7
Rooms is the next major stream after 006 closes), a recorded follow-up (the
memory-proposal concurrent-call gap as its own Q14 PR), and stale-fact corrections.
No recorded decision was reversed. Q9's first-public-release scope is unchanged;
R12's remaining public checks still wait on the demand gate (Q10).

Changes this revision:
  - Private-phase priority (owner, 2026-11-16): after 006 closes, Rooms (002, R7) is
    the next major stream. Order recorded: (1) close 006 (owner live check L1–L11,
    then T065; #103 merged 2026-11-17); (2) memory-proposal concurrent-call gap as its own Q14 PR;
    (3) 002/R7 Rooms; then R15 after Q16/Q17; 007/R9 after Q7 and the T001/T003
    package approval; 011; 008; 003; 004; 005; R13 private copy; R12 remainder when
    the demand gate is met. Spec 013 stays unassigned until the owner approves one
    contested proposal, in approval order.
  - 006 notes: #103 (PR7, T054–T064) merged 2026-11-17, with its Q14 review on #103
    itself; remaining work is the owner live check (L1–L11, T055), its results (T056,
    T057's date) and T065. (Merged with 1.20.2's #102 Q14 note.)
  - R8 row: workspace knowledge / 006 struck from the later-phases grouping (006 is
    already in-progress and depends on 001 and 010, not R7).
  - Stale wording: Q11 marked resolved in the Q10 sequencing paragraph, the early R13
    paragraph, and Q10's "still open" list (Q11 was resolved 2026-11-15); R12 progress
    notes a Deploy button is already in the README; 011 notes no longer say 007
    depends on 011; Q7 notes that 007 tasks already exist (the question stays open).

Specs affected: 006 (notes only; still in-progress), 002 (sequencing only; still
planned). R7, R8, R12, R13, 011, Q7, Q10 wording. No item status changes.
Open questions added/resolved: none

Previous revisions: 1.20.2 (2026-11-16) 006 PR6 merged and its Q14 review. Before that:
Version change: 1.20.1 → 1.20.2
Bump rationale: PATCH. A progress note on an in-progress item.

Changes this revision:
  - 006: notes record PR6 (#102) merged and the owner's post-merge Q14 review of it (a
    recorded comment on #101's thread naming #102's behaviour); PR7 progress

Specs affected: 006 (roadmap entry only)
Open questions added/resolved: none

Previous revisions: 1.20.1 (2026-11-15) 006 notes, #100 Q14. Before that:
Version change: 1.20.0 → 1.20.1
Bump rationale: PATCH. A progress note on an in-progress item; no status, scope or
decision changes.

Changes this revision:
  - 006: notes record PR2–PR5 merged (T001–T050) and the owner's post-merge Q14 review of
    #100 (recorded comment, 2026-11-15); PR6 needs a Q14 review before merge

Specs affected: 006 (roadmap entry only)
Open questions added/resolved: none

Previous revisions: 1.20.0 (2026-11-15) R15, Q16, Q17; 002 meetings are rooms. Before that:
Version change: 1.19.1 → 1.20.0
Bump rationale: MINOR. A new stage (R15, owner-approved email notifications, proposed,
undecided), two new open questions (Q16, Q17) and a material scope addition to 002 (owner
decision: meetings are rooms). No decision reversed; no spec number claimed. The 002
change is folded into 1.20.0 because 1.20.0 is still unmerged (same pull request), and a
scope change is itself MINOR.

Changes this revision:
  - R15 added (owner, 2026-11-15): owner-approved email notifications for scheduled or
    manual runs; stage row and entry; status undecided, not started; options C (interim
    default), A and B; no spec number yet (assigned in owner-approval order)
  - Q16 added: which notification option, and whether to build A
  - Q17 added: email provider, account and spend for A
  - 002 (owner, 2026-11-15): meetings are rooms, with no meeting type in the app; scope in
    adds persona facilitation, a durable revisioned outcome and a HOLD outcome; scope out
    adds use-case-specific app code and privately configured domain setups; C-13 added to
    governed by; notes record the decision and design inputs; R7 row wording; R15 links
    room outcomes to R7

Specs affected: 002 (roadmap entry only; not yet specced). R15 has no spec yet; 012's
"no built-in email" scope is unchanged
Open questions added/resolved: Q16, Q17 added

Previous revisions: 1.19.1 (2026-11-15) 006 in progress. Before that:
Version change: 1.19.0 → 1.19.1
Bump rationale: PATCH. A status transition: 006 specced → in-progress (PR1 of its tasks).

Changes this revision:
  - 006: status → in-progress; "In progress (2026-11-15)" note

Specs affected: 006
Open questions added/resolved: none

Previous revisions: 1.19.0 (2026-11-15) Q11 resolved, 006 planned and specced. Before that:
Version change: 1.18.0 → 1.19.0
Bump rationale: MINOR. A resolved open question (Q11: private Bitbucket copy, one-way
sync) and a material scope definition for 006 (undecided → planned: Google Drive first,
as indexed knowledge).

Changes this revision:
  - Q11: resolved (owner, 2026-11-15)
  - R13: gate met; stage row undecided → planned
  - 006: undecided → planned → specced; description, outcome, scope in/out, dependencies
    (001, 010), governing rules, spec dir, notes (FR-010 owner decision)

Specs affected: 006 (roadmap and new spec), R13
Open questions added/resolved: Q11 resolved

Previous revisions: 1.18.0 (2026-11-15) C-08 amended, 007 tasks and US5. Before that:
Version change: 1.17.3 → 1.18.0
Bump rationale: MINOR. An amended decision (C-08: Firecrawl joins Tavily as a documented
search service; vendor research tools allowed only as an optional source finder) and a
material scope addition to 007 (US5, FR-014, FR-015, SC-007), plus 007's task list.

Changes this revision:
  - C-08: amendment 2026-11-15 (Tavily and Firecrawl; source finder and fallback reader;
    report text never the brief)
  - 007 notes: tasks (73, spike-gated), spike check 6 answered, US5 added; artifact hook
    for 011 (007 stays independent of 011)

Specs affected: 007 (spec, plan, research R2/R14, data model, contracts, quickstart, tasks)
Open questions added/resolved: none

Previous revisions: 1.17.3 (2026-11-15) 012 verified. Before that:
Version change: 1.17.2 → 1.17.3
Bump rationale: PATCH. A status transition: 012 implemented → verified (owner agreement
2026-11-15, after the second debrief and a consistent verify-readiness check).

Changes this revision:
  - 012: status → verified; "Verified (2026-11-15)" note
  - R14 stage row and detail: "012 (verified; …)"

Specs affected: 012, R14
Open questions added/resolved: none

Previous revisions: 1.17.2 (2026-11-15) 012 implemented, R14 done. Before that:
Version change: 1.17.1 → 1.17.2
Bump rationale: PATCH. Status transitions: 012 in-progress → implemented (84/84 in scope,
second debrief with no must-address, verify-readiness consistent); stage R14 → done (exit
evidence met). Wording: 012 notes (009 verified; 84 in scope).

Changes this revision:
  - 012: status → implemented; "Implemented (2026-11-15)" note linking the debrief; stale
    009 sentence struck; task count "84 in scope"
  - R14 stage row → done, "012 (implemented; …)"; R14 detail: exit evidence met
  - 012 spec.md goal-mode test wording (debrief F2), outside the roadmap

Specs affected: 012, R14
Open questions added/resolved: none

Previous revisions: 1.17.1 (2026-11-15) 009 verified. Before that:
Version change: 1.17.0 → 1.17.1
Bump rationale: PATCH. A status transition: 009 implemented → verified (owner agreement
2026-11-15, after the debrief and a consistent verify-readiness check).

Changes this revision:
  - 009: status → verified; a "Verified (2026-11-15)" note
  - R12 row: "009 (verified)"

Specs affected: 009, R12 (012's dependency on 009 is now satisfied)
Open questions added/resolved: none

Previous revisions: 1.17.0 (2026-11-15) 009 implemented, Q8 resolved. Before that:
Version change: 1.16.0 → 1.17.0
Bump rationale: MINOR. A material scope clarification and a resolved open question: 009's
Outcome and Scope now say the public-release half (rows deferred to R12, L2 history) is
checked by R12's `--release` gate, following the 2026-11-15 L2 decision; Q8 resolved. Plus
the status transition 009 in-progress → implemented (009 T080, after T081 and the debrief).

Changes this revision:
  - 009: status → implemented; Outcome and Scope (in) wording (debrief F1, F2); an
    "Implemented (2026-11-15)" note linking the debrief, threat model, review record,
    removal checks, validation checklist and inventory
  - Q8: resolved (review record says `passed`, debrief F3)
  - R12 row: "009 (implemented)"

Specs affected: 009, R12
Open questions added/resolved: Q8 resolved

Previous revisions: 1.16.0 (2026-11-15) L2 deferred to R12, 012 T065. Before that:
Version change: 1.15.7 → 1.16.0
Bump rationale: MINOR. A changed decision on a release-gate row: 009's threat-model row L2
(private history published) is deferred to R12 by the owner (2026-11-15), following the
revised Q10 (the repo stays private). Plus 012 progress (T063, T064, T065 done; T020 and
T058 struck with pointers) and the stale notes found by roadmap sync 2026-11-15T0135.

Changes this revision:
  - Q10: follow-on note, L2 deferred to R12 (blocks only `threat-model:status --release`)
  - 009 notes: 77 rows, L2 deferred, the 009 check exits 0; T079 done (#79, #80, #81);
    remaining T081 (now runnable) and T080
  - 012 notes: 2026-11-15 progress (#77, #79, #82, #83, #84, #86, #87); T020 struck as not
    needed for now; T058 moved to rooms (R7/002); T065 done; 84 of 84 in scope; the
    2026-11-14 blocker list struck through
  - R14 row: 012 (in progress; 84/84, live check passed)

Specs affected: 009 (notes; threat model L2 status), 012 (notes, tasks), R14; Q10 note
Open questions added/resolved: none (Q10 stays resolved; follow-on recorded)

Previous revisions: 1.15.7 (2026-11-14) C-11 amendment in force. Before that:
Version change: 1.15.6 → 1.15.7
Bump rationale: PATCH. An already-recorded decision took effect: the C-11 amendment (owner
decision 2026-11-11) is in force since #72, when its Q14 review passed. No new decision,
no status change; 012 stays in-progress.

Changes this revision:
  - C-11: the amendment is marked in force (2026-11-12, #72); the "proposed, not yet in
    force" wording is struck through
  - R14 row and 012 Scope (in), Governed by: C-11 amendment in force
  - 012 notes: #73 (T038, T080, debrief 2026-11-14) and #74 recorded; tasks 81/86; the
    debrief's blockers to verified listed (C-13 deployment name, no live run, 009)

Specs affected: 012 (scope wording, governed-by, notes); C-11
Open questions added/resolved: none

Previous revisions: 1.15.6 (2026-11-13) 001 verified. Before that:
Version change: 1.15.5 → 1.15.6
Bump rationale: PATCH. Status transition: 001 in-progress → verified (owner, 2026-11-13). No
decision or scope changed.

Changes this revision:
  - 001 status: verified. Debrief 2026-11-13 F1 is closed: the owner accepted the scripted
    SC-001 time, with the other four timed criteria measured on the preview. F2 (V1 only
    partly live) is folded into that acceptance; F3 annotates SC-011 in spec.md as R12's.
  - Unblocks the items that depended only on 001: 002, 004, 005, 006, 007, 009 and 011.

Specs affected: 001 (status, notes)
Open questions added/resolved: none

Previous revisions: 1.15.5 (2026-11-13) measured pass recorded. Before that:
Version change: 1.15.4 → 1.15.5
Bump rationale: PATCH. Progress note only: debrief F1's measured pass recorded. No status,
decision or scope changed; 001 stays in-progress.

Changes this revision:
  - 001 notes: measured pass on a branch preview met SC-002, SC-006, SC-007 and SC-008;
    SC-001 timed by script (8.9 s; 2.7 s); F1 closes once the owner accepts scripted time

Specs affected: 001 (notes)
Open questions added/resolved: none

Previous revisions: 1.15.4 (2026-11-13) 001 outcome wording. Before that:
Version change: 1.15.3 → 1.15.4
Bump rationale: PATCH. 001's outcome line brought in line with decisions already recorded
(SC-011 and T115 moved to R12 by the owner on 2026-11-08, roadmap 1.12.0). No status,
decision or scope changed; 001 stays in-progress.

Changes this revision:
  - 001 outcome: the one-click-deploy wording struck through; SC-011 and T115 named as R12's
  - 001 notes: T115 is out of 001's scope and tracked under R12

Specs affected: 001 (outcome wording, notes)
Open questions added/resolved: none

Previous revisions: 1.15.3 (2026-11-12) stale progress text. Before that:
Version change: 1.15.2 → 1.15.3
Bump rationale: PATCH. Stale progress text corrected (Openpersona's review of #71). No
status, decision or scope changed.

Changes this revision:
  - 012 notes: #68 merged; the owner's Q14 review of #62, #63, #65 and #67 is recorded
    (on Openpersona's review, not Grok App's); T048 now records it and turns pre-approval
    on; PR10b numbered (#71); deployment names removed here, in R14 and in 010 (C-13)
  - R14 row: PR1–PR9b merged
  - 001 notes: 125 of 126 tasks (T115 moved to R12); the outcome line is left for the owner

Specs affected: 001 (notes), 012, R14
Open questions added/resolved: none

Previous revisions: 1.15.2 (2026-11-12) PR10 progress. Before that:
Version change: 1.15.1 → 1.15.2
Bump rationale: PATCH. Progress note only (012 PR10a #70 and PR10b). No status, decision or
scope changed.

Changes this revision:
  - 012 notes: PR10 progress; threat-model gate now blocks on L2, SR5, SR6; remaining tasks

Specs affected: 012
Open questions added/resolved: none

Previous revisions: 1.15.1 (2026-11-12) sync F3–F6. Before that:
Version change: 1.15.0 → 1.15.1
Bump rationale: PATCH. Status transitions and progress notes from the 2026-11-12 sync
(F3–F6), plus one owner clarification of 010's dependency field. No decision, scope or
outcome changed.

Changes this revision:
  - R12 planned → in-progress: #53, #54 and #55 recorded; remaining steps listed; final
    steps unscheduled under the revised Q10
  - 009 notes: threat model now 63 rows (60 closed, 2 accepted, L2 open); I6–I8 added in #54;
    open tasks T079–T081
  - 012 notes: #62, #63, #65 and #67 merged and waiting on the owner's Q14 review;
    pre-approval off until T048
  - 010 Depends on → none (owner, 2026-11-12): it built only on finished parts of 001, 009
    and R11; the old list is kept, struck through, in Notes. Clears spec-status's
    SS_VERIFIED_DEPENDENCY_CONTRADICTION.
  - 001 stays in-progress (owner, 2026-11-12); T115 tracked under R12

Specs affected: 009, 010, 012, R12
Open questions added/resolved: none

Previous revisions: 1.15.0 (2026-11-12) Q10 revised, R13 unblocked. Before that:
Version change: 1.14.2 → 1.15.0
Bump rationale: MINOR. A revised owner decision (Q10, interim for the current phase) and a
dependency change (R13 no longer waits for R12). Not MAJOR: the public release is deferred,
not abandoned, and its mechanics (keep this repo, rewrite history last) stay valid for when
it happens, so no existing entry is invalidated. Source: relay [internal ref] (2026-11-11),
confirmed by the owner 2026-11-12.

Changes this revision:
  - Q10 revised: the repo stays private for now; the private downstream version (R13) is
    built on it now; the public open-core release waits for the demand gate. The
    2026-11-11 resolution is struck through, not deleted.
  - Sequencing: "R13 follows R12" struck; R12 stays the public-release definition but is
    not scheduled
  - R13: depends on Q11 (owner) instead of R12; gate no longer needs R12 done; repository
    and sync arrangement being planned with Grok Bot ([internal ref])
  - R12 history-rewrite step and 009 notes: the rewrite happens only before a future
    public release

Specs affected: R12, R13, 009 (notes)
Open questions added/resolved: Q10 revised (interim); Q11 still open

Previous revisions: 1.14.2 (2026-11-12) 012 and R14 in progress. Before that:
Version change: 1.14.1 → 1.14.2
Bump rationale: PATCH. Status transitions only (sync report 2026-11-12T0016, F1 and F2).
No decision, scope or outcome changed.

Changes this revision:
  - 012 specced → in-progress: spec #57, PR1–PR8 #58–#65, PR9a #66 and review fixes #67
    merged; PR9b #68 open; tasks.md 69 of 86 on main
  - R14 planned → in-progress; stage table row updated

Specs affected: 012, R14
Open questions added/resolved: none

Previous revisions: 1.14.1 (2026-11-12) moved to .specify/memory, formatting. Before that:
Version change: 1.14.0 → 1.14.1
Bump rationale: PATCH. Location and formatting only. No decision, status, scope, outcome or
dependency changed.

Changes this revision:
  - Moved from ROADMAP.md to .specify/memory/roadmap.md, the extension's default path
    (roadmap-config.yml reset to the default; AGENTS.md, README, CONTRIBUTING, the release
    inventory, the handoff and open tasks now point here). Relative links rebased.
  - Planned Specs entries now use only the template's fields, so spec-status 0.1.2 can
    read them: nested bullets flattened (009, 012); "Progress" (009) and "Artifacts" (007)
    folded into Notes; Depends on lists only item IDs with a short note each, and the rest
    moved to Notes (003, 008, 010's R11 stage, 012); Spec dir holds only the path, with its
    description moved to Notes (009, 010, 012).
  - Stage R14: "Depends on" relabelled "Builds on" (stages are not ledger items).

Specs affected: none in substance (formatting in 003, 004, 006, 007, 008, 009, 010, 011, 012)
Open questions added/resolved: none

Previous revisions: 1.14.0 (2026-11-11) 012 and R14 added. Before that:
Version change: 1.13.0 → 1.14.0
Bump rationale: MINOR. Structural additions:
- a new planned spec, 012 (Scheduled persona runs, specced);
- a new stage, R14, sequenced before R12's remaining release checks;
- a proposed amendment to C-11, pending the owner's review and not yet in force.

No decision reversed.

Changes this revision:
  - 012 added [status: specced]; spec dir specs/012-scheduled-runs/
  - R14 stage added (planned); R12 now depends on R14
  - C-11: proposed per-schedule read pre-approval, pending review (Q14)

Specs affected: 012 (new), R12 (dependency)
Open questions added/resolved: none (notifications are handled by 012's webhook delivery)

Previous revisions: 1.13.0 (2026-11-11) Q10 resolved. Before that:
Version change: 1.12.0 → 1.13.0
Bump rationale: MINOR. New owner decision: Q10 resolved (2026-11-11). Keep this repo
and clean (rewrite) its git history before making it public, rather than publishing a
fresh repo. That is a new recorded decision and a material change to the R12 release
checklist (the rewrite is now a definite last step before going public). No existing
decision reversed; the prior Q10 text was a recommendation awaiting the owner. 009 stays
in-progress and R12 stays planned. Q11 and C-13 unchanged.

Changes this revision:
  - Q10 resolved (owner, 2026-11-11): keep this repo; rewrite history last before public
  - 009 notes: L2 now waits on the R12 history-rewrite step, not on the Q10 decision
  - R12: timed deploy, end-to-end check, and checklist wording updated for the decision;
    history rewrite recorded as the last R12 checklist step (not performed in this revision)

Specs affected: 009, R12
Open questions added/resolved: Q10 resolved

Previous revisions: 1.12.0 (2026-11-08) R6 done, SC-011 moved to R12. Before that:
Version change: 1.11.2 → 1.12.0
Bump rationale: MINOR. Material scope change: SC-011 (timed deploy under 15 minutes)
moves from R6's exit evidence to R12 (owner decision 2026-11-08 on the R6 debrief). R6
in-progress → done. No decision reversed.

Changes this revision:
  - R6 in-progress → done (#43, #45–#51; debrief 2026-11-08T1756)
  - SC-011 moved from R6 to R12; owner accepted CI evidence for quickstart V7–V15

Specs affected: 001 (R6), R12
Open questions added/resolved: none

Previous revisions: 1.11.2 (2026-11-08) 010 note corrected. Before that:
Version change: 1.11.1 → 1.11.2
Bump rationale: PATCH. Wording only: 010's follow-up note corrected (one UI fix; the
suspected consent-redirect issue was not a bug, per production logs).

Changes this revision:
  - 010 notes: follow-ups corrected

Specs affected: 010
Open questions added/resolved: none

Previous revisions: 1.11.1 (2026-11-08) 010 verified. Before that:
Version change: 1.11.0 → 1.11.1
Bump rationale: PATCH. Status transition only: 010 implemented → verified after the live
check against a real provider (owner decision 2026-11-08 on the revocation row).

Changes this revision:
  - 010 implemented → verified (debrief F2 closed; notes record the Notion check)

Specs affected: 010
Open questions added/resolved: none

Previous revisions: 1.11.0 (2026-11-08) 011 added. Before that:
Version change: 1.10.0 → 1.11.0
Bump rationale: MINOR. New planned spec 011 (Artifacts) added to the backlog. No decision
reversed; no stage status changed.

Changes this revision:
  - Added 011 — Artifacts [status: planned] (owner request 2026-11-07); 007 and 008 note
    that they build on it

Specs affected: 011 (new), 007, 008 (notes only)
Open questions added/resolved: none

Previous revisions: 1.10.0 (2026-11-08) R6 scope. Before that:
Version change: 1.9.0 → 1.10.0
Bump rationale: MINOR. R6's outcome and scope are recorded with three owner decisions,
and T115 (Deploy to Vercel button) moves from R6 to R12. R5 done, R6 in progress. No
decision reversed.

Changes this revision:
  - R5 in-progress → done (#42)
  - R6 planned → in-progress; outcome, scope, governed-by, owner decisions (R6 brief)
  - T115 moved to R12 (R12 already lists the button)

Specs affected: 001 (R5, R6), R12
Open questions added/resolved: none

Previous revisions: 1.9.0 (2026-11-08) R5 scope. Before that:
Version change: 1.8.4 → 1.9.0
Bump rationale: MINOR. R5's outcome and scope are recorded for the first time, with two
owner decisions (imported memories not imported; tool sources not exported), and R5 moves
planned → in-progress. No existing decision is reversed.

Changes this revision:
  - R5: outcome, scope in/out, governed-by, owner decisions (2026-11-08, R5 brief)
  - R5 planned → in-progress

Specs affected: 001 (US5)
Open questions added/resolved: none (the brief's two questions were answered by the owner)

Previous revisions: 1.8.4 (2026-11-08) 010 review passed. Before that:
Version change: 1.8.3 → 1.8.4
Bump rationale: PATCH. Wording on 010 from its debrief and the owner's review: a
Governed-by line, the review result, and the recorded behaviour change from #37. No status
change, new spec, decision or open question.

Changes this revision:
  - 010: Governed by C-02, C-06, C-11 (debrief F5)
  - 010: owner's review passed 2026-11-08 after four fixes in #41; #37's behaviour change
    recorded (debrief F3); still implemented until the real-provider check (F2)

Specs affected: 010
Open questions added/resolved: none

Previous revisions: 1.8.3 (2026-11-07) 010 implemented. Before that:
Version change: 1.8.2 → 1.8.3
Bump rationale: PATCH. Status transition for 010 (in-progress → implemented) and the
matching wording in R12's guide scope (OAuth-only servers now supported). No new spec,
decision or open question.

Changes this revision:
  - 010 in-progress → implemented (PRs #35–#40); rows T1–T11 closed in 009's threat model
  - R12 scope: the guide's compatibility table lists OAuth-only servers as supported

Specs affected: 010, R12
Open questions added/resolved: none

Previous revisions: 1.8.2 (2026-11-07) 010 in progress, placed next. Before that:
Version change: 1.8.1 → 1.8.2
Bump rationale: PATCH. Status transition for 010 (specced → in-progress) and the owner's
ordering decision for it. No new spec, decision or open question.

Changes this revision:
  - 010 specced → in-progress; owner placed it next, before R5, R6 and R12 (2026-11-07)

Specs affected: 010
Open questions added/resolved: none

Previous revisions: 1.8.1 (2026-11-07) 010 specced. Before that:
Version change: 1.8.0 → 1.8.1
Bump rationale: PATCH. Status transition for 010 (undecided → specced), filling in the
outcome and scope that an undecided entry may leave undefined. No new spec, decision or open
question, and no existing entry changes.

Changes this revision:
  - 010 undecided → specced: spec dir specs/010-oauth-tool-sources/, outcome and scope
    defined, owner clarifications recorded (shared sign-in per MCP server, one auth method
    per source, owner-entered clients in scope). Stage placement left to the owner

Specs affected: 010
Open questions added/resolved: none

Previous revisions: 1.8.0 (2026-11-07) R12 landing demo, Q15. Before that:
Version change: 1.7.0 → 1.8.0
Bump rationale: MINOR. Material scope addition to R12 (a public landing demo) and a new
Open Question (Q15). No decision reversed; C-13 holds (synthetic content only).

Changes this revision:
  - R12 scope (in): landing demo (owner, 2026-11-07): (a) a 30–45s looping video;
    (b) a no-signup "Try it" sandbox, mock model by default, one synthetic persona, tool
    step against a free no-auth public MCP server (read tools only, behind approval cards);
    (c) a "Deploy with Vercel" call to action after the demo. Abuse controls recorded
  - R12 landing demo (owner, 2026-11-07): (d) a labeled "Coming soon: group rooms" preview
    segment at the end of the video (three synthetic personas, scripted or mocked), linked
    to R7; it becomes a live sandbox room when R7 ships
  - New Q15: does the sandbox ever use a real model? (default: no, mock only)

Specs affected: R12 (references R7)
Open questions added/resolved: Q15 added

Previous revisions: 1.7.0 (2026-11-07) Q12 revised, 010 added. Before that:
Version change: 1.6.1 → 1.7.0
Bump rationale: MINOR. A resolved question (Q12) is revised by the owner, with a material
scope change to R12 and R13, and a new backlog entry (010) is added. No existing entry is
invalidated: the private/public boundary (C-13) still holds, because only example docs
become public.

Changes this revision:
  - Q12 revised (owner, 2026-11-07): the public repo documents how to connect popular
    official MCP servers (GitHub, Notion, Google Drive, Tavily and others) as worked
    examples, docs only. The owner's own connector setups, accounts, tokens and private
    prompts stay in the private fork (R13). No service presets in code
  - R12 scope (in): a "Connecting MCP servers" guide with the generic steps, a compatibility
    table (header auth works, stdio needs a bridge, OAuth-only not yet supported) and
    verified walkthroughs, recommending read-only first
  - R12 scope (out) and R13 reworded to match
  - New ledger entry 010: OAuth sign-in for tool sources [undecided]

Specs affected: R12, R13, 010 (new)
Open questions added/resolved: Q12 revised

Previous revisions: 1.6.1 (2026-11-07) R11 done. Before that:
Version change: 1.6.0 → 1.6.1
Bump rationale: PATCH — R11 status transition (planned → done). No new spec, decision or
open question.

Changes this revision:
  - R11 planned → done: write and unknown tools can be enabled at needs-approval (never
    automatic) after the 009 review passed. SC-004 is met for write tools
    (`write-tools.test.ts`), and 009 row P7 is closed. Tasks T122–T126 are in 001 tasks.md
  - 009 notes: only L2 (Q10) remains open

Specs affected: 001, 009
Open questions added/resolved: none

Previous revisions: 1.6.0 (2026-11-07) R12 scope additions, R11 unlocked. Before that:
Version change: 1.5.3 → 1.6.0
Bump rationale: MINOR — material scope addition to R12 (README screenshots, a one-click
"Deploy with Vercel" button, an end-to-end release check) and a new post-release step
(submitting to the Vercel templates gallery); R11's gate is met. No decision reversed.

Changes this revision:
  - R11: gate met. The 009 write-tool review passed on 2026-11-07 (owner comment reviews of
    #27 and #29, `specs/009-security-hardening/reviews/write-tools.md`); R11 may start
  - R12 scope (in): a public README with screenshots (synthetic data only); a one-click
    "Deploy with Vercel" button with the required environment variables; an end-to-end
    release check on a preview deploy (the live security scenarios and the clean-clone
    install) before Q10
  - R12 scope (out) / after release: submit the public project to the Vercel templates
    gallery, after the repo is public and the owner approves the submission
  - 009 notes: review passed; only L2 (Q10) remains

Specs affected: 009, R11, R12
Open questions added/resolved: none (Q10 still open; it decides L2)

Previous revisions: 1.5.3 (2026-11-07) 009 in progress. Before that:
Version change: 1.5.2 → 1.5.3
Bump rationale: PATCH — 009 status transition (specced → in-progress) with progress notes.
No new spec, decision or open question.

Changes this revision:
  - 009 specced → in-progress: built in PRs #21–#25 and #27–#28, plus the part 8 PR
    (write-tool gate). The threat model has 46 rows closed, 2 accepted (I4, D4), L2 open
    and P7 deferred to R11
  - 009 notes: the remaining steps are the owner's recorded reviews (#27, part 8), the
    write-tool review record (`reviews/write-tools.md`), and Q10 for L2

Specs affected: 009
Open questions added/resolved: none

Previous revisions: 1.5.2 (2026-11-07) 009 specced, Q14 answered, R4 F6 resolved. Before that:
Version change: 1.5.1 → 1.5.2
Bump rationale: PATCH — 009 status transition (planned → specced) and wording; Q14 answered by
the owner; R4 debrief F6 resolved. No new spec, decision or open question.

Changes this revision:
  - 009 planned → specced: specs/009-security-hardening/ (spec, plan, research, threat model,
    data model, contracts, quickstart, 88 tasks). Owner clarifications 2026-11-07: the owner's
    recorded PR review counts as the non-author review; key rotation is required before
    release; the history review covers the full history plus the published tree
  - Stage table: R12 spec column reads "009 (specced)"
  - Q8: the review record now has a concrete home (still resolves when the review passes)
  - Q14 answered (owner, 2026-11-07)
  - R4 debrief F6 resolved: preview deploys failed on the Neon free-plan branch limit, outside
    the repo; fixed in the Vercel and Neon settings
  - Cross-cutting: the repo moved to decision-crafters; CI runs on Blacksmith (PR #16)

Specs affected: 001 (R4 note), 009
Open questions added/resolved: Q14 resolved; Q8 still open until the review passes

Previous revisions: 1.5.1 (2026-11-06) R4 verified. Before that:
Version change: 1.5.0 → 1.5.1
Bump rationale: PATCH — R4 status transition (done → verified) after the live rerun;
R6 carry-over wording. No new spec, decision or open question.

Changes this revision:
  - R4 done → verified (live rerun 2026-11-06 on gpt-oss:120b after PR #18, all steps pass;
    checklists/r4-live-check.md)
  - R6 carry-over from the R4 live check: Memory tab loading state, pending proposals in
    the Memory tab, "Not grounded" tag on personal/memory replies

Specs affected: 001
Open questions added/resolved: none

Previous revisions: 1.5.0 (2026-11-06) release gate R11/R12, R13, 009, C-13. Before that:
Version change: 1.4.1 → 1.5.0
Bump rationale: MINOR — new stages R12 (open-source release readiness) and R13 (private
downstream fork), new decision C-13 (public/private boundary), open questions Q9–Q14; Q9 and Q12 resolved by the owner.
No existing decision reversed; no deadline added.

Changes this revision:
  - R12 added: security review (spec 009) + threat model, non-author review record,
    R3/R4 live verification, public docs, synthetic examples, contribution guide, release
    inventory, licence/dependency and history review, installability and deploy check
  - R13 added: private downstream fork (for example on Bitbucket) for personal and
    multi-brand additions, after R12; not limited to one brand
  - C-13 added: the public repo carries no private records, configuration or prompts
  - Q8 reworded to drop an external message reference from the public file
  - Q9 and Q12 resolved (owner, 2026-11-06): first-release scope includes R11 behind the
    009 review; service connectors live in the private fork
  - Q10, Q11, Q14 and C-13 recorded as recommended, awaiting owner; Q13 open
  - Stage table reordered: R11 and R12 (release gate) before R7–R10

Specs affected: 009 (new, not yet specced)
Open questions added/resolved: Q9–Q14 added; Q9, Q12 resolved; Q8 proposed to resolve as spec 009

Previous revisions: 1.4.1 (2026-11-06) R4 done. Before that:
Version change: 1.4.0 → 1.4.1
Bump rationale: PATCH — R4 status transition and notes after the R4 debrief; R6 carry-over
wording. No new spec, decision or open question.

Changes this revision:
  - R4 in-progress → done (implemented 2026-11-06, PR #14; not yet verified: the live
    model run of quickstart V12 is pending, debrief F1)
  - R4 debrief linked
  - R6 carry-over from R4: a "deleted" state on chat memory cards; an origin excerpt on
    the proposal card (debrief F4, F5)
  - 001 notes: US1–US4 done, 97 of 121 tasks

Specs affected: 001
Open questions added/resolved: none (Q7, Q8 still open)

Previous revisions: 1.4.0 (2026-11-05) C-12, R4 started. Before that:
Version change: 1.3.1 → 1.4.0
Bump rationale: MINOR — new decision C-12 (owner decisions 2026-11-05 on the R4 brief) and
R4 scope recorded; R4 status transition. C-02 and C-11 still hold and are not reversed.

Changes this revision:
  - R4 planned → in-progress; scope (in/out), governing constraints and the brief added
  - C-12 added: propose_memory approval path, proposal card fields, soft delete

Specs affected: 001
Open questions added/resolved: none (Q7, Q8 still open)

Previous revisions: 1.3.1 (2026-11-03) R3 done. Before that:
Version change: 1.3.0 → 1.3.1
Bump rationale: PATCH — R3 status transition and wording after the R3 debrief and live
check; no new spec, decision or open question.

Changes this revision:
  - R3 in-progress → done (verified 2026-11-03: automated tests plus a live run on
    gpt-oss:120b, after an instruction fix found by that run)
  - R3 exit evidence: e2e file name corrected to tests/e2e/tools-approvals.spec.ts
  - R6 carry-over: T087 mock tool timers and three tool-card polish items
  - 001 notes: US1–US3 done, 87 of 121 tasks

Specs affected: 001
Open questions added/resolved: none (Q7, Q8 still open)

Previous revisions: 1.3.0 (2026-11-03) C-11, R11, Q7, Q8, R3 started. Before that:
Version change: 1.2.1 → 1.3.0
Bump rationale: MINOR — new decision C-11, new stage R11, material scope change to R3
(every tool call approved; write tools deferred). C-02 still holds and is not reversed.

Changes this revision:
  - R3 status planned → in-progress; scope and exit evidence rewritten for C-11
  - C-11 added (owner decisions 2026-11-03, spec.md clarification session 2026-11-03)
  - R11 added: write tools, gated on a written security review
  - Q7 (007 search tools without readOnlyHint under C-11) and Q8 (where the security
    review lives) added

Specs affected: 001, 007
Open questions added/resolved: Q7, Q8 added

Previous revisions: 1.2.1 (2026-10-24) 007 plan written; 1.2.0 (2026-10-24) C-10, Q6 resolved; 1.1.1 (2026-10-24) Q5 resolved,
Tavily; 1.1.0 (2026-10-24) added 007, 008, C-08, C-09, Q5, Q6; 1.0.1 (2026-10-24) stage R2
done; 1.0.0 (2026-10-24) created entries 001–006, C-01..C-07, Q1–Q4.

Notes: Harvested from .specify/memory/constitution.md, specs/001-grounded-persona-chat/
(spec.md Assumptions, tasks.md Notes) and the session that installed Spec Kit. No PRD
or ADR directory exists. Stage table follows the R0–Rn layout from the
tosin2013/invoice-exception-desk reference repo.
-->

# Persona Studio — Spec Roadmap

Living, non-binding map of the specs planned for Persona Studio. It is **not a
commitment to order or scope**. It keeps the decisions, outcomes and constraints
from the constitution and spec discussions so they are not lost before the spec that
needs them is written. Specs are scoped and clarified when they are started.
Foundations: the project [constitution](constitution.md) (v1.0.0).

Status legend (lifecycle): **undecided** · **needs-info** · **planned** ·
**specced** · **in-progress** · **implemented** · **verified** · **deferred** ·
**abandoned**.

How agents use this file: run `/speckit-roadmap-brief` (Claude) or
`/speckit.roadmap.brief` (opencode) before implementing a stage, and the matching
`debrief` after. Only `speckit.roadmap.write` edits this file. The resume packet for
the active spec is [`specs/001-grounded-persona-chat/handoff.md`](../../specs/001-grounded-persona-chat/handoff.md).

---

## Stages

Owner is the accountable party; the reviewer approves stage exit.

| ID  | Objective (one line)                                                                                         | Spec / tasks                             | Depends on       | Owner                       | Status      |
| --- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ---------------- | --------------------------- | ----------- |
| R0  | Foundation: tooling, schema, owner sign-in, owner scoping, UI on mocks                                       | 001 Setup + Foundational (T001–T031)     | —                | Implementer (review: Tosin) | done        |
| R1  | MVP part 1: create a persona, ingest knowledge, get a cited answer                                           | 001 US1 (T032–T061)                      | R0               | Implementer (review: Tosin) | done        |
| R2  | MVP part 2: return to a conversation by its address, citations survive source changes                        | 001 US2 (T062–T070, T119)                | R1               | Implementer (review: Tosin) | done        |
| R3  | Live MCP read tools, every call behind an approval card (C-11)                                               | 001 US3 (T071–T087)                      | R1               | Implementer (review: Tosin) | done        |
| R4  | Private memory the user controls (propose, accept, edit, delete)                                             | 001 US4 (T088–T097)                      | R1               | Implementer (review: Tosin) | verified    |
| R5  | Quick create, import/export, versions view, hard delete                                                      | 001 US5 (T098–T104, T118, T120, T121)    | R1               | Implementer (review: Tosin) | done        |
| R6  | Polish: settings, accessibility, secrets test, mock removal, deploy check, quickstart run                    | 001 Phase 8 (T105–T117)                  | R2–R5            | Implementer (review: Tosin) | done        |
| R11 | Write tools: write/unknown MCP tools behind approval, run at most once (first release)                       | 001 FR-022/023, SC-004 (T122–T126)       | R3, 009 review   | Implementer (review: Tosin) | done        |
| R14 | Scheduled persona runs: unattended runs that pause for approval, inbox, continuity, goal mode, webhooks      | 012 (verified; 84/84, live check passed) | R6, R11          | Implementer (review: Tosin) | done        |
| R12 | Open-source release gate: 009 security review, threat model, docs, examples, contributing                    | 009 (verified)                           | R4, R6, R11, R14 | Implementer (review: Tosin) | in-progress |
| R7  | Rooms: group chat with several personas, per-tool-call approvals in rooms; meetings are rooms                | 002 (not yet specced)                    | R6               | Implementer (review: Tosin) | planned     |
| R8  | Later phases: persona-to-persona runs, shared memory and soul evolution, multi-user, ~~workspace knowledge~~ | ~~003–006~~ 003–005                      | R7               | —                           | undecided   |
| R9  | Research runs: a persona researches a question with web tools and returns a cited brief                      | 007 (specced and planned)                | R3               | Implementer (review: Tosin) | planned     |
| R10 | Book writing: chapters drafted from research or a story bible, every change approved                         | 008 (specced, not planned)               | R9               | Implementer (review: Tosin) | planned     |
| R13 | Private downstream fork for personal and multi-brand additions, outside the public repo                      | none in this repo (C-13)                 | Q11 (owner)      | Tosin                       | planned     |
| R15 | Owner-approved email notifications for scheduled or manual runs (proposed)                                   | none yet; number in approval order       | R14, 009 rows    | Tosin                       | undecided   |

R9 builds the durable run engine that 003 later reuses (C-10). R14 (added 2026-11-11, owner)
comes before R12's remaining release checks, so the first release includes scheduled runs.

**Sequencing (owner decision 2026-11-06, Q9):** the first public release is R0–R6 plus
R11 and R12: grounded single-persona chat with citations, saved chats, memory, MCP tool
integrations with approval cards including write tools, docs and synthetic examples. MCP
integrations land before the repo goes public. R11 ships in that release but is enabled
only after the spec 009 security review passes. ~~The private downstream fork (R13) follows
R12.~~ Rooms (R7), later phases (R8), research runs (R9) and books (R10) come after the
first release.

**Revised 2026-11-11 (owner, Q10 interim):** the repo stays private and the public release
waits for the demand gate. R12 still defines what a public release needs, but it is not
scheduled. R13 (the private downstream version, built on this private repo) no longer waits
for R12; ~~its arrangement is still open (Q11).~~ Q11 was resolved 2026-11-15.

**Revised 2026-11-16 (owner):** in this private phase, after 006 closes, the next major
stream is Rooms (002, R7). Q9 still stands: rooms, research and books come after the first
public release; that release is unscheduled under Q10, so private-phase work proceeds in
this order: (1) close 006 (#103, the owner's live check L1–L11, T065); (2) the
memory-proposal concurrent-call gap as its own Q14 PR; (3) 002/R7 Rooms (specify, then
implement). Then: R15 after Q16 and Q17; 007/R9 Research after Q7 and the owner's approval
of the T001/T003 packages; 011 Artifacts; 008 Book writing; 003; 004; 005; R13 (the
private copy, already decided under Q11); R12's remaining public-release checks when the
demand gate is met. **013 (owner, 2026-11-21):** Persona skills with sandboxed
execution ~~is now planned; the number is assigned.~~ is now specced (2026-11-21,
docs PR #168); the number remains assigned. It is not inserted into the
private-phase order above. ~~The next unused number stays unassigned until the owner
approves another proposal (R15 still has no number), in approval order.~~
**014 (owner, 2026-11-22):** Persona generator is now specced; the number is
assigned. It depends on 002 (verified). Implementation waits for 003. It is not inserted into the
private-phase order above. The next unused number stays unassigned until the
owner approves another proposal (R15 still has no number), in approval order.

### R0 — Foundation

- **Exit evidence:** `pnpm typecheck`, `pnpm lint`, unit and integration suites green; owner
  setup refuses a second sign-up (quickstart V1, SC-013).

### R1 — Cited answer (MVP part 1)

- **Exit evidence:** quickstart V2–V5 and V16; `tests/integration/chat-grounded.test.ts`,
  `ingestion.test.ts` and `tests/e2e/grounded-chat.spec.ts` green (SC-001, SC-002, SC-003).

### R2 — Conversation restore (MVP part 2)

- **Done 2026-10-24.** Debrief: `specs/001-grounded-persona-chat/roadmap-reviews/debrief-2026-10-24T1215.md`.
  T065–T067 (server-loaded transcript, redirect, conversation actions) had already shipped
  with R1; R2 added the tests, rename/delete, `getCitation` refresh and scroll anchoring.

- **In scope:** server-loaded transcripts, latest-conversation redirect, rename/delete,
  `getCitation` with `removed`/`changed` status, snapshot route, stopped-stream persistence,
  scroll preservation.
- **Out of scope:** tools (R3), memory (R4), sharing a conversation with another user (005).
- **Exit evidence:** quickstart V6, V7; `citation-snapshot`, `source-snapshot`, `chat-abort`
  integration tests and `tests/e2e/restore.spec.ts` green (SC-009, FR-013, FR-014, FR-017, FR-018).

### R3 — Live tools and approvals

- **Scope (in), per C-11:** MCP tool sources with encrypted credentials; read tools set to
  "needs approval" or "off"; an approval card for every call naming the persona, tool,
  source and full arguments; at-most-once execution after approval; denied calls stay
  denied; tool-result citations `[Tn]`; drift detection; unreachable-source fallback.
- **Scope (out):** the "automatic" permission; enabling write or unknown tools (moved to R11).
- **Delivery:** small stacked PRs per task group, CI green, merged only after Tosin's review.
- ~~**Exit evidence:** quickstart V10, V11; fake MCP server tests cover auto read, decline
  (0 calls), approve (exactly 1 call), concurrent approvals and replay (SC-004).~~
  Superseded 2026-11-03 by C-11.
- **Exit evidence:** quickstart V10, V11 (as amended for R3); tests with the mock model and
  the hand-written fake MCP server cover approve (exactly 1 call), decline (0 calls), a tool
  error, several pending approvals, concurrent approvals and replay, and that write/unknown
  tools can't be enabled or called (SC-004 as amended); ~~`tests/e2e/approvals.spec.ts`~~
  `tests/e2e/tools-approvals.spec.ts` (renamed so it runs after `grounded-chat.spec.ts`) covers
  approve, deny and a tool error; no credential appears in any client payload (FR-025).

- **Verified 2026-11-03:** PRs #8–#10 merged at `690058d`; debrief
  `specs/001-grounded-persona-chat/roadmap-reviews/debrief-2026-11-03T1905.md`; live run with
  `gpt-oss:120b` and the fake MCP server in
  `specs/001-grounded-persona-chat/checklists/r3-live-check.md`. The live run found that the
  model asked for permission in prose after a decline; the tool instructions were fixed and
  the rerun passed approve, decline, tool error and reload.

### R4 — Private memory

- **Scope (in), per C-12:** the internal `propose_memory` tool creating `proposed` rows with
  origin message and a "similar memory exists" flag; a proposal card with Accept, Edit &
  accept and Reject, one proposal at a time (no bulk accept); edit and delete of accepted
  memories; the editor memory list with pending proposals (G8); accepted memories in the
  context panel; only accepted, private, same-persona memories reach the instructions.
- **Scope (out):** shared memory and soul evolution (004); rooms (002); export with memory
  (R5, US5); clearing deleted text (C-12).
- **Governed by:** C-02, C-03, C-06, C-12. Changes to approval or memory behavior need a
  review from a maintainer other than the author (constitution).
- **Brief:** `specs/001-grounded-persona-chat/roadmap-reviews/brief-2026-11-05T1940.md`
  (PROCEED WITH UPDATES; F1–F3 resolved by C-12).
- **Exit evidence:** quickstart V12; memory state machine and isolation tests green (SC-005, SC-012).
- **Result (2026-11-06):** done. Built in PR #14; automated tests green (unit 110,
  integration 76, e2e V12 with the mock model). Debrief:
  `specs/001-grounded-persona-chat/roadmap-reviews/debrief-2026-11-06T1255.md` (PROCEED
  WITH UPDATES, no must-address finding). `verified` waits on a live run of V12 with
  `gpt-oss:120b`, recorded as `checklists/r4-live-check.md` (debrief F1).
- **Verified (2026-11-06):** the first live run failed. The grounding refusal caught the
  preference statement, so no proposal was made. PR #18 fixed the instructions. The rerun
  on `gpt-oss:120b` passed every V12 step, and a factual question outside the sources was
  still refused. Evidence: `checklists/r4-live-check.md`.
- **Debrief F6 resolved (2026-11-07):** preview deploys had failed since PR #12 because the
  Neon free plan's 10-branch limit was full of preview branches from merged PRs. The cause
  was outside the repo. 9 stale branches were deleted, preview deployment retention was set
  to 1 day (Neon removes a preview branch with its deployment), and GitHub now deletes merged
  head branches. The PR #16 preview passed.

### R5 — Setup and portability

- **Outcome:** a solo owner creates personas by name in seconds, moves a persona's
  definition between deployments as a documented file, sees what changed in each saved
  version, and can delete a persona permanently, without one persona ever seeing another's
  knowledge or memory.
- **Scope (in):** name-only Quick create (FR-001); import (parse, then review before
  saving; unsupported fields listed) and export of a versioned persona file covering
  identity, voice, values, boundaries, avatar and accent, with accepted memories only when
  the owner opts in (FR-006); `docs/persona-format.md`; a read-only Versions tab with a
  change summary (FR-005); hard delete with the name typed to confirm, built on 009's
  `deletePersona` (FR-002); the cross-persona retrieval isolation test (SC-005).
- **Scope (out):** restoring an old version (FR-005); tool sources in the export format;
  importing memories; rooms; R6 polish.
- **Governed by:** C-02, C-03, C-12, C-13; 009 rows D3, S1, U1/U2; 010 FR-014.
- **Owner decisions (2026-11-08, on the R5 brief):** (a) memories found in an imported
  file are listed as unsupported and not imported; nothing becomes a memory without the
  owner (C-02). (b) Tool sources are left out of the export format; a re-imported persona
  starts with no tools. Export is built from an allow-list of fields and must never contain
  credentials or any `*_ciphertext` value, with a test (010 debrief F6, FR-025).
- **Brief:** `specs/001-grounded-persona-chat/roadmap-reviews/brief-2026-11-08T0140.md`.
- **Done 2026-11-08** (#42): quick create, versioned persona file with allow-list export
  and parse-then-review import, Versions tab, typed-name hard delete, retrieval isolation
  test, e2e for V2/V13.
- **Exit evidence:** quickstart V2, V8, V13; retrieval isolation and hard-delete tests green (SC-005).

### R6 — Polish and release check

- **Outcome:** the first-release build has no placeholder UI, a working Settings page,
  accessible primary screens (zero serious or critical axe violations, keyboard-only pass),
  times in the viewer's zone, the carried-over card and panel fixes, and a recorded
  quickstart (V1–V16) and deploy check under 15 minutes.
- **Scope (in):** T105–T107 (settings, default and per-persona model, never showing key
  values); T108 (real or hidden viewer, status and counts); T109–T111 (sliders,
  live regions, reduced motion, 360 px, axe and keyboard e2e); T112 closed out against the
  existing secrets sweeps plus settings; T113 (local times); T114 trimmed (below); T116
  (AGENTS.md); T117 (quickstart and deploy check, with 010's real-provider check); the R2,
  R3 and R4 carry-overs below.
- **Scope (out):** T115, the README Deploy to Vercel button (moved to R12, owner
  2026-11-08); rooms (R7); restoring versions; the R12 sandbox and its exception to 009 P8.
- **Governed by:** C-04, C-05, C-06, C-11, C-12, C-13; 009 P8 and L5; constitution VIII.
- **Owner decisions (2026-11-08, on the R6 brief):** (a) T114 trims the mock layer
  (`lib/mock-chat.ts` and demo-only browser paths) but keeps the mock model
  (`lib/server/ai/mock-model.ts`) for tests and `AI_PROVIDER=mock`; the sandbox exception
  to P8 is decided in R12. (b) The synthetic "Sample" personas stay behind
  `STUDIO_DEMO_DATA=1` (never in production) as fixtures. (c) T115 moves to R12.
- **Brief:** `specs/001-grounded-persona-chat/roadmap-reviews/brief-2026-11-08T0200.md`.
  Delivered in five PRs: settings and placeholders; accessibility and local times; card
  carry-overs; mock trim and T112; release check and AGENTS.md.

- **Carry-over from R3:** T087 (remove the mock tool timers once demo personas no longer
  use the mock approval flow); tool-card polish from the live check: the reply text renders
  above the tool card, an empty bubble shows while a card waits, and the decision time
  appears only after a reload.

- **Carry-over from R4:** a chat memory card whose memory was later deleted still reads
  "Saved to memory"; show a deleted state (an additive `status` value under C-12(b)). Quote
  a short excerpt of the origin message on the proposal card (debrief F4, F5). From the
  R4 live check (non-blocking): (a) a loading state for the Memory tab, which shows blank
  lists until it loads; (b) list pending proposals in the Memory tab while the chat card
  is live; (c) don't show "Not grounded" on replies that engage with a personal statement
  or memory, so it isn't read as a refusal; keep it for ungrounded factual replies.

- **Carry-over from R2:** re-check that closing the source panel keeps the transcript
  position on a narrow window (with T110); the desktop test did not reproduce the original loss.

- **Exit evidence:** quickstart V1–V16 recorded in `specs/001-grounded-persona-chat/checklists/`;
  axe with zero serious/critical violations (SC-010); deploy to first cited answer under
  15 minutes (SC-011); secrets never leave the server (FR-025).
- **Done 2026-11-08** in #43, #45–#51. Live release check in
  `checklists/r6-release-check.md`: V2–V6 and V16 pass live with the real model, V1
  partial; the owner accepted CI evidence for V7–V15. SC-010 met (axe, desktop and 360 px);
  FR-025 covered by the secrets sweeps. **SC-011 moved to R12** (owner, 2026-11-08): the
  CLI-made test project hit two setup problems (framework preset; Blob webhook key), both
  fixed in #50, so the run wasn't a fair timing. Debrief:
  `roadmap-reviews/debrief-2026-11-08T1756.md`.

### R11 — Write tools

- **Gate:** the spec 009 security review of write-tool execution has passed and is linked
  here (Q8). R11 is part of the first public release (Q9) and sits inside the R12 gate.
- **Gate met (2026-11-07):** [`reviews/write-tools.md`](../../specs/009-security-hardening/reviews/write-tools.md)
  says `passed` (owner comment reviews of #27 and #29). R11 starts with a separate PR that
  sets `WRITE_TOOLS_REVIEWED = true` in `lib/server/mcp/policy.ts` and adds the P7 tests.
- **Result (2026-11-07):** done. Write and unknown tools can be set to "Needs approval",
  never automatic; every call shows a card that warns it can change data and runs once only
  if approved. SC-004 is met for write tools (`tests/integration/write-tools.test.ts`), and
  009 row P7 is closed with removal checks. The R3-era tests were updated to the R11 rule.
  Needs the owner's recorded review (tool permissions, Q14).
- **Exit evidence:** SC-004 for write tools: approve runs exactly once, decline runs 0
  times, concurrent approvals and retries never double-run; the review's findings are closed.

### R14 — Scheduled persona runs

- **Outcome:** the owner puts a persona on a schedule, and it runs unattended and safely:
  - each scheduled time runs once;
  - tool calls pause with a deadline and wait in an inbox;
  - read tools can be pre-approved per schedule;
  - cost limits apply, there are no catch-up bursts, and crashed runs don't block the
    schedule;
  - the persona knows its schedule and continues across runs, can propose schedules, and can
    work toward a bounded goal;
  - results can reach the owner by a signed webhook.
- **Spec:** `specs/012-scheduled-runs/` (86 tasks in 10 PRs; 84 in scope after T020 and T058 were struck). Three PRs need the owner's
  recorded review (Q14):
  - awareness: a new cardless tool;
  - pre-approval: amends C-11 (review passed; in force since #72);
  - proposals and goal mode.
- **Builds on:** R6, R11 (done). **Before:** R12's remaining release checks.
- **Exit evidence:**
  - quickstart Q1–Q21 recorded;
  - SR1–SR14 closed with removal checks and merged into 009's threat model;
  - a live run on the owner's deployment with the real model, including an approval from the inbox.
- **Progress (2026-11-15):** exit evidence met: Q1–Q21 recorded (#79), SR1–SR14 closed and
  merged (#70, #72), live check passed on production with an approval from the inbox (#84,
  #86). 012 implemented (1.17.2) and verified (1.17.3); stage done.

### R12 — Open-source release readiness

- **Progress (2026-11-28, owner):** steps (1)–(5) are done.
  - **Audit:** `release/pre-public-audit.md` covers all refs, PR heads and GitHub text. No real secrets were found; internal ids, the company name and a v0 chat id were removed from the current files (#272).
  - **History:** rewritten with the owner's go, then published as a new repository (Q10 revised 2026-11-28). Author emails are GitHub noreply addresses.
  - **Release gate:** threat row L2 is closed, and `threat-model:status --release` passes (129 rows, 0 open).

  Remaining: (6) the repository goes public (owner), then `NEXT_PUBLIC_REPO_URL` turns on the landing page's GitHub links and Deploy button (016).

- **Progress (2026-11-25, owner):** the release path is started (Q10 revised). Order:
  (1) the Next.js security upgrade, 16.4.3 → 16.4.6 (#216, owner-approved install);
  (2) the remaining development-only audit findings (1 critical, 10 high on 2026-11-25;
  none in production dependencies); (3) the remaining R12 items: the timed deploy
  (SC-011), the end-to-end release check and the landing demo (#188); (4) the history
  rewrite, with the owner's explicit go; (5) `threat-model:status --release` passes (L2
  closes); (6) the owner makes the repository public and the landing links return
  (`repoUrl` in `components/landing-page.tsx`, #215). Until then the landing page makes
  no open-source or GitHub claims (#187, #215). The Bitbucket fork (R13, Q11) is
  unchanged.
- **Progress (2026-11-12):** in progress. Done: the R12 brief and the "Connecting MCP
  servers" guide (#53), safe Markdown replies with threat rows I6–I8 (#54), and the README
  screenshots with the mock model recorded (#55). Remaining: the Deploy button (001 T115),
  the timed deploy (SC-011), the end-to-end release check, the landing demo and, last, the
  history rewrite. Under the revised Q10 (2026-11-11) the public release itself waits for
  the demand gate, so R12's final steps are not scheduled.
- **Progress (2026-11-16):** a Deploy with Vercel button is already in the README; it is
  documented as working once the repository is public, and Blob store setup is still
  manual. Remaining unchanged: the full one-click path (001 T115), the timed deploy
  (SC-011), the end-to-end release check, the landing demo and, last, the history rewrite.
- **Scope (in):** R11 write tools, enabled only after the 009 review passes; generic MCP
  tool-source support and its docs (no service-specific presets); spec `specs/009-security-hardening` (spec, plan, tasks) with a threat model
  covering outbound requests (SSRF, DNS rebinding, connection IP pinning), owner sign-in and
  owner-only access, secret encryption and key rotation, approval rules, instructions planted
  in documents, tool results and memory, upload limits, data deletion and keeping data out
  of logs — each risk mapped to a test; a recorded review by someone other than the author
  of the approval, memory and tool-execution code (constitution; R3 debrief F6, R4 debrief
  F2); live-model checks for R3 and R4 (`checklists/r4-live-check.md`, R4 debrief F1); a
  public README, install guide, SECURITY.md (disclosure route), CONTRIBUTING.md and code of
  conduct; synthetic example personas and knowledge only (no real people or private
  documents); a generic tool-source guide showing how to connect any MCP server read-only;
  a **"Connecting MCP servers" guide** (Q12 revised 2026-11-07): the generic steps, a
  compatibility table (remote HTTP/SSE servers with a header token work directly; local
  stdio servers need an HTTP bridge, shown in the guide; OAuth-only servers are supported
  through 010's sign-in, whose section is already in `docs/connecting-mcp-servers.md`), and walkthroughs for popular official servers (GitHub, Notion, Google
  Drive, Tavily), each verified against the vendor's current setup when written, starting
  read-only. Docs only: no presets in code and no credentials;
  a release inventory of every tracked file and of git history (authors, trailers, deploy
  references, secrets scan); a licence and dependency review (MIT, third-party licences,
  notices); an installability check from a clean clone with one model provider key, and a
  passing preview deploy (SC-011; R4 debrief F6); **the timed deploy (SC-011, under 15 minutes
  from import to the first cited answer) moved here from R6** (owner, 2026-11-08), timed
  through the dashboard import or the Deploy button on this repo (~~once Q10 is
  decided~~; Q10 resolved 2026-11-11: keep this repo and rewrite history last, before
  going public). Added 2026-11-07 (owner):
  - the public README with screenshots of the studio, a cited answer, an approval card and a
    memory card, all taken with synthetic sample data;
  - a one-click **Deploy with Vercel** button in the README that sets up the project, its
    database and storage and asks for the required environment variables;
  - an **end-to-end release check** ~~before Q10~~ before the history rewrite and
    going public (Q10 resolved 2026-11-11): the live security scenarios on a preview
    deploy with the real model (009 quickstart S-V5–S-V11), and the clean-clone install to a
    first cited answer, recorded under `checklists/`.
  - a **landing demo** on the public page (owner, 2026-11-07), synthetic content only (C-13):
    - (a) a 30–45 second looping video: a synthetic persona answers with a citation, the
      cited passage opens highlighted, it honestly refuses a question its sources don't
      cover, a tool call shows an approval card, and a stated preference produces a memory
      proposal card;
    - (b) a no-signup **"Try it" sandbox**: one preloaded synthetic persona, the mock model
      by default (no token cost, no owner data), suggested questions, and state that resets
      (every change is discarded per visit). Its tool step calls a free, no-auth public
      remote MCP server with read tools only, still behind approval cards. Recommended
      (verified 2026-11-07 by initialize + tools/list): primary Microsoft Learn MCP
      (`https://learn.microsoft.com/api/mcp`, streamable HTTP; `microsoft_docs_search`,
      `microsoft_docs_fetch`, `microsoft_code_sample_search`), backup DeepWiki MCP
      (`https://mcp.deepwiki.com/mcp`, streamable HTTP; `read_wiki_structure`,
      `read_wiki_contents`, `ask_wiki_question`). The persona should fit the server (a docs
      guide); recheck both endpoints and their terms when built;
    - (c) a **Deploy with Vercel** call to action after the demo;
    - (d) a clearly labeled **"Coming soon: group rooms"** segment at the end of the video:
      three synthetic personas with distinct viewpoints (for example a skeptic, a builder
      and a user advocate) discuss one topic, take turns with a visible next speaker and a
      color per persona, each cites its own sources, and they end with a summarized
      solution. It may be scripted or mocked but must be labeled as a preview. Group rooms
      are R7, not the first release; when R7 ships, this segment becomes a live sandbox
      room. Synthetic content only (C-13);
    - abuse controls: the existing 009 rate limits applied to sandbox visitors, no write
      tools in the sandbox, and an allowlist containing only the demo MCP endpoint. Whether
      the sandbox ever uses a real model is Q15.
  - a **history rewrite** as the last R12 checklist step before going public (Q10
    resolved 2026-11-11): keep this repo and clean its git history (L2: private emails
    and a deploy URL in 2 commits). The rewrite needs the owner's explicit go for the
    force-push. Every open PR and clone must then be rebased or re-cloned. This revision
    records the decision only; the rewrite itself is not done here. (Q10 revised
    2026-11-11: the repo stays private for now, so the rewrite happens only before a
    future public release, after the demand gate.)
- **Scope (out):** changing repository visibility, the licence or publishing a release
  (owner actions after the history rewrite; Q10 resolved 2026-11-11); the owner's own
  connector setups, accounts, tokens and private prompts, and any service presets in
  code (R13); rooms, research runs and books (R7, R9, R10).
- **After release (owner):** submit the public project to the Vercel templates gallery for
  visibility. This needs the repository public, the deploy button working, and the owner's
  approval of the submission.
- **Governed by:** C-02, C-06, C-11, C-13. Resolves Q8.
- **Exit evidence:** R11 exit evidence met after the 009 review passed; 009 tasks done with each threat-model row linked to a passing test; a
  non-author review recorded; R3 and R4 `verified`; a clean-clone install reaches a first
  cited answer; the release inventory and secrets/history scan recorded with no open
  findings; the history rewrite complete (L2 closed) after the owner's explicit go,
  last before going public; the owner signs off.

### R13 — Private downstream fork

- **Revised 2026-11-11 (owner, Q10 interim):** R13 no longer waits for R12. The Decision
  Crafters version is built on this private repo now; the public release waits for the
  demand gate. The repository and sync arrangement is being planned with Grok Bot (relay
  [internal ref]) ~~and stays open under Q11~~. Q11 was resolved 2026-11-15. Release and
  security gates (009, C-13) still apply.
- **Intent:** ~~after R12,~~ the owner may keep a private fork (for example on Bitbucket) for
  personal projects and several brands. It pulls from the public repo and adds private
  integrations on top of the public interfaces. It is not tied to a single brand. The
  owner's own Notion, Google Drive and GitHub setups (accounts, tokens, private prompts) are
  configured here, on top of the generic MCP support. How to connect those servers is
  documented publicly as examples (owner decisions 2026-11-06 and 2026-11-07, Q12).
- **Boundary:** nothing from the fork flows back except generic, reviewed changes through the
  normal public contribution path (C-13). This roadmap records only that the fork exists as
  an option; its contents are tracked privately.
- **Gate:** ~~R12 done and~~ the owner confirms the fork model (Q11; recommended: Bitbucket,
  one-way sync from upstream, generic fixes returned as upstream PRs). **Met 2026-11-15:**
  Q11 resolved as recommended.

### R15 — Owner-approved email notifications (proposed)

- **Added 2026-11-15 (owner):** record the request for email notifications so it isn't
  lost. Proposed only: nothing is specced, planned or started, and no send capability is
  authorized by this entry.
- **Need:** scheduled or manual runs (012) sometimes need to notify the owner, or a
  recipient the owner has approved, by email. Today the notifications are the Runs inbox,
  the sidebar count and the optional signed webhook; 012 lists built-in email as out of
  scope, and nothing in the code sends email.
- **Options (owner decision, Q16):**
  - **C — Draft only (interim default):** the run drafts the email; the owner sends it
    from their own mail client, and a receipt is recorded. Studio sends nothing, so no new
    send capability or threat rows. Little or no code.
  - **A — Native outbox:** a notification is only proposed by the model; the server writes
    an outbox row with a unique idempotency key on (source, revision, notification class,
    recipient); every send needs its own approval card (C-02) showing recipient, subject
    and body; recipients come from an owner-managed allow-list, never from model text; an
    uncertain outcome (timeout, server error, crash after sending starts) goes to a HOLD
    state for the owner to reconcile and is never retried automatically; an email never
    counts as a decision or as approval to change any record. Rough effort: about 5–7
    days, plus review.
  - **B — Mail connector, drafts only:** a mail MCP server as a tool source (010) that may
    only create drafts the owner sends; a write tool, so always behind a card (C-11). No
    service preset in code (Q12).
- **Builds on:** R14 (012 runs, inbox and approvals); 009 threat model. Notifying the
  owner of a room's outcome builds on R7 (002) once rooms exist.
- **Gate:** before any option that lets Studio send (A, or B beyond drafts) ships: new 009
  threat-model rows with removal tests (at least: sending to an address not on the
  allow-list, duplicate sends, a resend after an uncertain outcome, planted text causing a
  send, header injection, provider key exposure, email bodies leaking knowledge or tool
  results, send-volume abuse), a review of the existing rows it touches (P1, P2, P7, I2,
  I4, SR7, SR8, SR11, U4, L1), and the owner's recorded review (Q14). A provider account
  and key need the owner's approval (Q17).
- **Governed by:** C-02, C-04, C-06, C-11, C-13, Q12, Q14; constitution IV, V, IX.
- **Number:** no spec number yet. 013 was assigned to persona skills with sandboxed
  execution (owner, 2026-11-21). A later number is assigned in owner-approval order
  when this stage is approved.
- **Boundary:** generic only. Private workflows that use notifications are configured in
  the private copy (R13), not here (C-13).
- **Related, 2026-11-29 (owner):** password-reset email is specified separately in 019
  (Resend; fixed messages to the stored owner address only, never reachable from a model
  or tool). It authorizes no other sending: R15 stays proposed, and Q16 and Q17 stay open.

### R9 — Research runs

- **Exit evidence:** 007 SC-001 to SC-006; a run against a fake search tool source stays
  within its limits, resumes after a restart, and ignores instructions planted in a page.

### R10 — Book writing

- **Exit evidence:** 008 SC-001 to SC-005; a nonfiction chapter drafted from a brief with
  every claim cited; a planted story-bible contradiction is flagged; Markdown export opens cleanly.

---

## Vision & End States

- A solo user can create several personas in minutes, give each its own knowledge, and get
  answers that cite exactly where they came from, or say plainly that they don't know.
- Every lasting change (a tool write, a memory, a persona edit) happens only with the
  owner's explicit approval, and the record of that approval is kept.
- Personas can later talk together in rooms and run tasks with each other, without giving
  up the grounding and approval guarantees of the one-to-one chat.
- A persona can research a question on the web and help write a book from what it found,
  with every fact cited and every change to the manuscript approved by the owner.
- The engine stays open source, self-hostable with one click on Vercel, and usable with
  one model provider key.

## Constraints & Decisions

- **C-01 — Grounded by default:** answers cite stored passages or state that the knowledge
  doesn't cover the question. Constitution III (non-negotiable).
- **C-02 — The user approves every lasting change:** write tools, memories and persona
  changes need an individual approval; there is no bulk accept. Constitution IV (non-negotiable).
- **C-03 — Single owner per deployment in phase 1:** every owned row carries `owner_id` so
  multi-user (005) can be added without a data migration. spec.md FR-029, FR-029a.
- **C-04 — Solo-first, add-ons off by default:** business add-ons (execution receipts,
  knowledge version verification, corporate workflows) are never required by the core.
  Constitution II.
- **C-05 — Provider-agnostic models:** Ollama Cloud is the default through an
  OpenAI-compatible adapter; no provider-specific code in core flows. Constitution VI.
- **C-06 — Tested trust boundaries:** allow-lists, approval gating, memory isolation and
  citation owner scoping need automated tests before merge. Constitution IX.
- **C-07 — Spec Kit is the workflow:** specify → plan → tasks → implement → converge;
  only committed artifacts cross an agent handoff. Integrations installed: Claude Code
  (default) and opencode.
- **C-08 — Web search is a tool source, not a built-in vendor:** research runs (007) use
  any search service connected as a live MCP tool source (001 US3), so there is no new
  required deployment secret. **Default chosen by the owner (2026-10-24): Tavily**
  (official MCP server with search and page-extract tools, free tier with no card). Its
  API key is a tool-source credential, stored encrypted like any 001 tool source, never a
  deployment env var. The 007 plan confirms current Tavily limits on tavily.com. Other
  services (Exa, Brave Search) still work by connecting them as a tool source instead.
  **Amended 2026-11-15 (owner):** Tavily and **Firecrawl** (`https://mcp.firecrawl.dev/v2/mcp`)
  are both documented services. Both mark their tools read-only (checked live, 007
  research R2). Their own research tools (`tavily_research`, `firecrawl_agent`) may serve
  only as an optional **source finder**: their page addresses are read and verified like
  search results, and their report text never becomes the brief (Constitution III; 007
  research R14, US5). A service's page reader may be an optional fallback reader.
- **C-09 — Fiction is grounded by its story bible:** for fiction books (008) the story
  bible is the book's knowledge; drafts may invent, and contradictions with the bible are
  flagged. Nonfiction keeps full citation grounding. Constitution III needs no amendment.
- **C-10 — 007 builds the durable run engine (owner decision 2026-10-24):** research runs
  use the Vercel Workflow SDK with the AI SDK `WorkflowAgent` for resume after restart,
  approval pauses (`needsApproval`), progress streams and cancel. It self-hosts on the
  Postgres World. The 007 plan starts with a one-day spike proving: the Ollama model via
  `@ai-sdk/openai-compatible` inside a workflow, a Tavily MCP tool inside a step, an
  approval resuming exactly once, no repeated step after a restart, and the Postgres World.
  If the spike fails, 007 uses a step loop on Vercel Queues instead. 003 reuses the engine
  for several personas. Details: `specs/007-research-runs/research.md` R1.
  **Note (owner, 2026-11-21, 007 debrief F5):** the spike proved approval pauses (check 2:
  an approval resuming exactly once), but 007's runs don't use them: their tools run under
  run grants (C-11). **003 is the first to deliver approval pauses**, for its runs' tool
  approvals (Q2: the whole run pauses, with a deadline, in the Runs inbox).

- **C-11 — R3 approves every tool call; write tools wait (owner decisions 2026-11-03):**
  in R3 every live tool call, read included, shows an approval card naming the requesting
  persona, the tool, its source and the full arguments, and nothing runs before approval;
  a denied call stays denied. "Automatic" is not offered in R3. Write and unknown tools are
  listed but locked off and never exposed to the model until a written security review
  exists (stage R11). Tool credentials stay encrypted on the server with
  `APP_ENCRYPTION_KEY` and never reach the client (FR-025). Tests use the mock model and a
  hand-written fake MCP server. Recorded in spec.md (clarification session 2026-11-03),
  tasks.md Phase 5 and plan.md Implementation decisions. Tightens C-02; does not reverse it.
  ~~**Proposed amendment (owner decision 2026-11-11, spec 012; pending the owner's recorded
  review, Q14; not yet in force):**~~ **Amendment (owner decision 2026-11-11, spec 012; in
  force since 2026-11-12, #72, after the owner's recorded Q14 review passed):** in a scheduled run, read-only tools may run without a card
  only when the owner pre-approves them for that one schedule. Each such call is recorded and
  labelled "Pre-approved by schedule {name}". The pre-approval stops applying if the tool's
  definition changes or it stops being a read tool. Write and unknown tools always pause.
  Gated in code by `SCHEDULE_PREAPPROVAL_REVIEWED`, ~~which stays false until the review
  record `specs/012-scheduled-runs/reviews/preapproval.md` says passed~~ now `true`: the
  review record `specs/012-scheduled-runs/reviews/preapproval.md` says passed (2026-11-12).
  Constitution IV already allows allow-listed read tools.
  **Amendment (research run grants, 007; recorded 2026-11-21 after the debrief, in force
  since each gate's Q14 review passed):** when the owner starts a research run, they may
  grant that run its tools: the search tool ("Allow up to N calls to `<tool>` in this run",
  #133 → #135), an optional fallback reader ("… only for pages the built-in reader can't
  read", bounded by the page limit, #154 → #158) and an optional source finder ("one call",
  plus its status tool for up to 5 minutes, #155 → #158). The run then calls them without a
  card, for that run only. Each grant names one tool, needs the owner's explicit consent at
  start, stores the tool's fingerprint and re-checks it before every call (a changed tool
  loses the grant), is refused for write, switched-off, disabled-source or drifted tools,
  and never changes the tool's saved permission. Chat, schedules and every other tool still
  wait for a card. Gated in code by `RESEARCH_RUN_GRANT_REVIEWED`,
  `RESEARCH_READER_GRANT_REVIEWED` and `RESEARCH_FINDER_GRANT_REVIEWED`, each tied by a
  test to its review record in `specs/007-research-runs/reviews/` (all passed). Threat rows
  RR1 and RR7.
  **Amendment (spec 022, room read pre-approval; recorded 2026-12-03 with 022 PR3; in force
  since the gate PR #108 merged, 2026-12-03, after the owner's recorded Q14 reviews of PR2,
  PR3 and the review points (#104, #105, #107), written acceptance of RP-A1 and T026; the
  owner's review of #108 itself came after the merge):** ~~Proposed amendment (…; pending the
  owner's recorded Q14 review of PR2 and PR3 and written acceptance of RP-A1; not yet in
  force).~~ in a room whose switch is on, read tools on the list the owner
  confirmed for that room run without a card in independent rounds the owner starts (a
  facilitator's opening included; not Discuss, in-turn rounds, a facilitator's closing,
  members' replies after an opening, room runs, schedules or chats), at most 8 a round and
  4 a reply, arguments of at most 200 characters, none after 180 s into the turn's request.
  Each call is recorded (`decided_by = 'room'`, with its round) before it runs, listed per
  round and marked "Pre-approved for this room". A tool that changed or stopped being an
  eligible read tool, or a member that left, loses it; the room says Needs review. Turning
  it off or removing an entry applies to the next call. Write and unknown tools always wait
  for a card. Gated in code by `ROOM_READ_PREAPPROVAL_REVIEWED` (~~false~~ `true` since #108), tied by a
  test to `specs/022-room-read-preapproval/reviews/preapproval.md` (Outcome passed). Threat
  rows RP1–RP8 (RP4 closed with T026) and the accepted risk RP-A1 (up to 1,600 characters a
  round to a listed server), ~~not yet signed~~ signed by the owner 2026-12-03 (#107).
  **Amendment (spec 027, session read grants; recorded 2026-12-08 with 027 PR3b; in force
  with the gate PR, 027 PR4, once the owner's recorded Q14 review of it passes and it
  merges, after the owner's Q14 reviews of PR1–PR4a (links in
  `specs/027-session-read-grants/reviews/grant.md`), written acceptance of SG-A1 (#139,
  2026-12-08) and the race run on a real Postgres (T030, passed 2026-12-09)):**
  ~~Proposed amendment (…; pending the owner's recorded Q14 reviews of PR2a–PR3b, written
  acceptance of SG-A1 and the race run on a real Postgres (SG4, T030); not yet in
  force).~~ on a read tool's card
  the owner may choose "Approve, and allow for the rest of this session". The grant covers
  one persona, one read tool set to "Needs approval" on one server, in one session (a
  chat's or a room's own session, ending after 30 minutes idle or on End session, or a
  room run). Calls it covers run without a card, up to 25, then 75 after a second grant,
  then 100 per persona, per tool, per session, with arguments of at most 200 characters
  and no copied 8-word passage from another member's reply or a tool result; each is
  recorded (`decided_by = 'session'`) before it is sent and shown as "Allowed for this
  session". The card holds the grant, not each call after it. Stop allowing and End
  session apply to the next call; a tool that changed, a member who left or a server
  address that changed loses it. Write and unknown tools always wait for a card, and their
  cards never offer a grant. Gated in code by `SESSION_READ_GRANT_REVIEWED` (~~false~~ `true` from PR4), tied
  by a test to `specs/027-session-read-grants/reviews/grant.md` (Outcome ~~pending~~ passed). Threat
  rows SG1–SG9 (~~SG4 open until the race run~~ SG4 closed with T030, 2026-12-09) and the accepted risk SG-A1 (up to 100 calls
  of 200 characters per persona, per tool, per session to a server the owner allowed), ~~not yet signed~~ signed by the owner 2026-12-08 (#139).

- **C-12 — R4 memory decisions (owner decisions 2026-11-05, on the R4 brief):**
  (a) `propose_memory` does not show a tool approval card: it only writes a `proposed` row
  that has no effect until the owner accepts the proposal card, so that card is the
  approval. It is exempted from `toolApproval` by exact name only; any other tool without
  an MCP policy stays denied (tested), and the `<tools>` instruction text is corrected.
  (b) `MemoryProposalPartData` in `contracts/ui-message-types.ts` is widened additively with
  the origin message and a "similar memory exists" flag (spec US4 AS1 and edge case).
  (c) Delete stays a soft delete to `deleted` as in data-model.md; the text is kept and
  never used again, which preserves the SC-012 acceptance record. Applies C-02; does not
  change C-11, which covers live MCP tools.

- **C-13 — Public/private boundary (recommended, awaiting owner confirmation):** the public repo
  holds only the generic engine, public interfaces, documentation and synthetic examples.
  Private brand records, agent-coordination configuration and records, governed prompts,
  credentials, tenant or account mappings and custom integration details never enter the
  public repo, its history, issues or examples. Private additions live downstream (R13) and
  use the same public interfaces (tool sources over MCP, model providers, knowledge ingestion).
  External registries stay canonical for their own records; an import into Studio is a
  version-stamped, read-only copy and never a second source of truth.

## Planned Specs

### Phase 1

### 001 — Grounded persona chat [status: verified]

- **Description:** One-to-one chat with a single knowledge-grounded persona: knowledge
  ingestion, hybrid retrieval with citations, saved conversations, live MCP tools with
  approvals, private memory, import/export.
- **Outcome:** ~~quickstart V1–V16 pass and SC-001 to SC-013 are met on a one-click deploy.~~
  quickstart V1–V16 pass and SC-001 to SC-010, SC-012 and SC-013 are met on a Vercel
  deploy. SC-011 (timed one-click deploy) and T115 (the Deploy button) belong to R12
  (owner, 2026-11-08, roadmap 1.12.0).
- **Scope (in):** user stories US1–US5 and Polish (stages R0–R6).
- **Scope (out):** rooms, persona-to-persona runs, shared memory, soul evolution,
  multi-user, Notion/Drive as indexed knowledge, localization.
- **Depends on:** none.
- **Governed by:** C-01 through C-07.
- **Spec dir:** specs/001-grounded-persona-chat/
- **Notes:** ~~US1 and US2 are done (71 of 121 tasks). US3 (R3) is in progress under C-11.~~
  ~~US1–US3 are done (87 of 121 tasks, 2026-11-03); US3 shipped under C-11. R4 (US4) in
  progress under C-12 (2026-11-05).~~ ~~US1–US4 are done (97 of 121 tasks, 2026-11-06).~~ 125 of 126
  tasks done (2026-11-12); the one open task, T115 (the Deploy button), moved to R12. US4
  shipped under C-12 and was verified live on 2026-11-06. `components/room-chat.tsx` stays hidden behind
  `features.rooms=false` until 002. T115 is out of 001's scope and tracked under R12
  (2026-11-13). Debrief 2026-11-13 F1 (timed criteria not evidenced), owner chose to measure:
  the measured pass on a branch preview with the real model (2026-11-13, `001-measure-sc`
  at 93932ea, `checklists/sc-measured-pass.md`) met SC-008 (5/5 ready in 2.8–3.3 s), SC-007
  (p90 0.78 s), SC-006 (p95 47 ms) and SC-002 (19/20 replies cited, exactly 95%; 19/19
  citations support). SC-001 was timed by script on the same preview, not by hand: 8.9 s
  to a cited answer and 2.7 s for three name-only personas (system time, a lower bound on a
  first-time person's). ~~F1 closes if the owner accepts scripted time for SC-001; until then
  001 is not proposed verified.~~ The owner accepted the scripted SC-001 time and closed F1,
  with V1's partial live run folded into that acceptance (debrief F2). SC-011 in `spec.md` is
  annotated as R12's (F3). 001 recorded verified (owner, 2026-11-13).
  Issue #100 (Soul tab model label disagrees with the model that served the reply).

### Phase 2

### 002 — Rooms [status: verified]

- **Description:** Group conversations where several personas take turns in one room.
- **Outcome:** a user can open a room with two or more personas; each reply is grounded
  in that persona's own knowledge, and tool calls use the same per-call approval cards as 001.
- **Scope (in):** room model and routes, turn-taking, moving `room-chat.tsx` from its single
  approval flag to per-tool-call approvals. **Added 2026-11-15 (owner):** a persona can
  facilitate (conduct) a room across turns; a room's outcome or summary is captured durably
  with a revision; an uncertain or contested outcome is held (HOLD), not acted on.
- **Scope (out):** autonomous runs without the user (003), shared memory (004).
  **Added 2026-11-15 (owner):** use-case-specific meeting types or app code (structured
  multi-persona sessions are just rooms, and their behavior lives in the personas);
  domain-specific setups such as governance meetings, which owners configure privately
  (R13, C-13) and which aren't shipped.
- **Depends on:** 001.
- **Governed by:** C-01, C-02, C-06, C-13.
- **Spec dir:** specs/002-rooms/
- **Notes:** deferred from 001 (tasks.md Notes, spec.md Assumptions). **Owner decision
  2026-11-15:** meetings use rooms; no meeting type is defined in the app, only personas in
  a room. Design inputs for the 002 spec: facilitation is a persona's role, not a room
  feature; the durable outcome is a revisioned record of the room, not a memory or a
  persona change (C-02, C-12 still apply); a HOLD outcome needs the owner before anything
  acts on it. Any notification of an outcome goes through R15, and a notification is
  never a decision or an approval. **Specced 2026-11-17:** owner decisions in the spec's
  Clarifications: all members reply unless the owner names some; a facilitator speaks
  first and last; a model never decides who speaks; two round styles per room
  (independent, the default, and in turn) plus an owner-started discuss round, chosen after
  research on multi-agent conformity (research R1–R2); a draft outcome may be edited before
  acceptance. PR slices PR1–PR6 in plan.md; PR3 (room tool approvals) and PR5 (outcomes)
  need the owner's Q14 review. **Progress 2026-11-18:** PR1 (#112), PR2 (#113, #114) and
  PR3a (#115, server: rounds, turns, both round styles, discuss, per-member approvals)
  merged; PR3 split into PR3a (server) and PR3b (UI). **Q14:** the owner's post-merge
  review of #115 is a recorded comment on #115
  ([comment](https://github.com/decision-crafters/Persona-Studio/pull/115#issuecomment-6969909515),
  2026-11-18). **Implemented 2026-11-19:** PR3b (#116, #117), PR4 (#118), PR5 (#119:
  outcomes as immutable revisions; HOLD needs the owner's resolution note; accepting
  changes nothing else), PR6a (#120) and PR6b (threat rows RM1–RM8 closed with removal
  checks, README, quickstart record) complete all 51 tasks. The owner's Q14 review of #119
  is pending; record it before proposing verified. **Verified 2026-11-19 (owner):** the Q14
  review of #119 is the owner's recorded comment on #119
  ([comment](https://github.com/decision-crafters/Persona-Studio/pull/119#issuecomment-7016565808),
  2026-11-19); 51/51 tasks, no diagnostics. Optional follow-up: a short room pass with a
  live model (the quickstart ran on the automated suites). **Bug 2026-11-24:**
  [#204](https://github.com/decision-crafters/Persona-Studio/issues/204), outcome drafts
  fail silently on OpenAI-compatible providers whose JSON mode needs "json" in the
  prompt; the failure isn't logged or shown (assessment:
  `.specify/bugs/outcome-draft-json-mode/`). It also affects 003 run drafts.

### Later phases

### 003 — Persona-to-persona runs [status: verified]

- **Description:** Personas work through a task together without a turn from the user, on durable workflows.
- **Outcome:** the owner gives a room a goal and the room's members work on it without the
  owner, round after round, within limits; the run survives restarts, pauses whole for any
  approval, and ends with an outcome draft (or HOLD) that the owner accepts, edits or
  discards in the room. A run can start on demand or from a schedule.
- **Scope (in):** a room run with a goal; ~~rounds driven by the room's style and
  facilitator~~ rounds planned by the run (the first independent, later ones in turn), with
  the room's facilitator opening and closing each; per-run limits (rounds, ~~steps,~~ time,
  tokens) and a stop; durable, resumable execution on
  007's engine; the whole run pausing for an approval with a deadline in the Runs inbox;
  ending in 002's outcome draft (HOLD rules unchanged); starting from a 012 schedule
  (its reserved room column); run history in the room.
- **Scope (out):** handoff chains between personas (a fixed A → B → C pipeline); shared
  memory (004); multi-user rooms (005); research inside a run beyond the members' own tools
  (007 runs separately); notifications beyond 012's inbox and webhook (R15).
- **Depends on:** 002, 007 (the durable run engine it builds under C-10), 012 (schedules and
  the Runs inbox).
- **Governed by:** C-02, C-06, C-10, C-11, C-12, C-13; constitution IV (runs pause while an
  approval is pending and while the owner is typing) and VII (durable, capped runs).
- **Spec dir:** specs/003-persona-runs/
- **Notes:** The constitution names durable workflows for multi-persona runs. ~~How approvals
  pause a run is open (Q2).~~ **Planned 2026-11-19 (owner):** a run is a room working on a
  goal (Q1, Q2 resolved). Specify, clarify and plan now; implementation waits for 007's
  engine, so 007 resumes after 003's plan. **Specced 2026-11-19:**
  [spec](../../specs/003-persona-runs/spec.md), 5 stories (goal run P1, approvals pause
  the run P1, control while it runs P2, scheduled room runs P2, run history P3),
  FR-001–FR-022, SC-001–SC-008. **Planned 2026-11-19:** plan (engine 007, model
  reference, a step per member turn, hook plus deadline for approvals, typing window, a
  goal-met tool only in the facilitator's closing slot), research R1–R9, data model,
  contracts, quickstart V1–V12, 39 tasks in PR1–PR6 (Q14 on PR3 and PR4), threat rows
  RN1–RN8 (renamed from RR; 007 owns RR1–RR12). Implementation waits for 007 PR2 (engine); 007 resumes next.
  **Implemented 2026-11-22 (owner):** T001–T039 done across #163 (PR1), #169 (PR2a), #171
  (PR2b), #173 (PR3, approval pause), #175 (PR4, typing pause, goal met, owner input),
  #176 and #178 (PR5, room schedules), #179 (PR6a, run history), #181 (PR6b, edge cases;
  turning Rooms off ends a run), #183 (Q14 gates on) and #184 (PR6c, threat rows RN1–RN8
  closed with removal checks, docs, quickstart record). Q14 reviews passed with no
  findings: #173 ([comment](https://github.com/decision-crafters/Persona-Studio/pull/173#issuecomment-7072741042))
  and #175 ([comment](https://github.com/decision-crafters/Persona-Studio/pull/175#issuecomment-7072741256)).
  Changes from the plan, recorded in tasks.md: no stream route (the panel polls); every
  tool call in a run waits (pre-approval for runs isn't built); turns run one at a time;
  room schedules repeat only and keep their run limits (migration 0019, three new run
  reasons). The quickstart's V6 (typing, by hand), V11 (a real restart) and V12 (a
  keyboard-only pass) each have a manual step left for a live check. A run's turns count
  against the owner's chat reply limit (Q23). **Debrief 2026-11-23**
  ([report](../../specs/003-persona-runs/roadmap-reviews/debrief-2026-11-23T1212.md), #200):
  proceed with updates, no must-address findings. F1 and F2 applied above (round planning;
  three limits, no separate step limit). F3: pre-approving read-only tools for runs (FR-009)
  isn't built, so every tool call in a run waits for the owner. F4 (the manual quickstart
  steps) and F5 (Q23) await the owner. **Manual checks 2026-11-24 (F4):** V6, V11 and V12
  ran by hand on `main` d617f72 and found
  [#202](https://github.com/decision-crafters/Persona-Studio/issues/202) (V11 fails: a run
  stays stuck after a server restart, because nothing starts the workflow World at boot
  and the member-turn step has no retry left), [#203](https://github.com/decision-crafters/Persona-Studio/issues/203)
  (the round label shows the rounds done as the total during a run, and repeats after an
  owner message) and [#205](https://github.com/decision-crafters/Persona-Studio/issues/205)
  (keyboard focus falls to the page after Start and Stop). Assessments are in
  `.specify/bugs/` (Bug Triage Workflow). ~~Verified waits on fixing all three, #202 first,
  and re-running V6, V11 and V12.~~
  **Manual checks re-run 2026-11-25 (F4):** V6, V11 and V12 ran by hand on `main`
  `8006993` (4:06–4:17 PM ET, America/New_York; local `pnpm dev`, PGlite, Local World,
  Rooms on, two synthetic personas) and passed. V11 restart-recovery 2 of 2 (resumed in
  about 12 s and 4 s; each run reached its round limit and created an outcome draft).
  V6 typing guard passed. V12 keyboard and accessibility passed (axe: 0 serious or
  critical). [#202](https://github.com/decision-crafters/Persona-Studio/issues/202) was
  closed after the rerun
  ([comment](https://github.com/decision-crafters/Persona-Studio/issues/202#issuecomment-7179072222)).
  #203–#205 and #221–#223 are fixed (#209, #210, #211, #225, #226, #227). F4 is
  resolved. Q23 (F5) remains open and does not block verified.
  **Follow-up debrief 2026-11-25**
  ([report](../../specs/003-persona-runs/roadmap-reviews/debrief-2026-11-25T1956.md)):
  ready to record verified; no must-address findings.
  **Verified 2026-11-25 (owner):** verify-readiness consistent (39/39 tasks; 002, 007
  and 012 satisfied; no error diagnostics). Recorded after the Nov 23 debrief (F1–F3
  applied in 1.28.1; F4 resolved above) and the Nov 25 manual checks.

### 004 — Shared memory and soul evolution [status: undecided]

- **Description:** Memory shared across personas, and persona changes proposed by the persona itself.
- **Outcome:** _to be defined_
- **Scope (in):** _to be defined_
- **Depends on:** 001 (US4).
- **Governed by:** C-02.

### 005 — Multi-user accounts, sharing and roles [status: undecided]

- **Description:** More than one user per deployment, with sharing and roles.
- **Outcome:** _to be defined_
- **Scope (in):** _to be defined_
- **Depends on:** 001.
- **Governed by:** C-03, C-04.

### 006 — Workspace knowledge sources [status: verified]

- **Description:** ~~Notion, Google Drive and similar as indexed knowledge, not only as live tools.~~
  Google Drive files and folders as indexed, cited persona knowledge, not only as live
  tools. Google Drive first; Notion and similar later (owner, 2026-11-15).
- **Outcome:** the owner picks Drive files or folders for a persona, approving each
  addition; their text is indexed through the existing knowledge pipeline, kept in step as
  files change, removed when a file is deleted or access is lost, and cited like any
  source, with a link back to the file. ~~Nothing is written to Drive.~~ Indexing never
  writes to Drive; the owner can also create new Drive documents from persona replies and
  research briefs, one approved document at a time (owner, 2026-11-15).
- **Scope (in):** Drive connected as a tool source through Google's Drive MCP server
  (`drivemcp.googleapis.com`, OAuth through 010); choosing files and folders; ingestion
  into persona knowledge; change detection and re-sync; removal on deletion or lost
  access; citations with the file's link; an end-to-end check of Drive's live read and
  approved write tools as documented in `docs/connecting-mcp-servers.md`; creating new
  Drive documents from persona replies, research briefs (007) or the owner's own text,
  each approved, never editing or replacing existing files; spreadsheets, presentations
  and PDFs where Google's Drive server supports them (the plan researches which).
- **Scope (out):** Notion and other workspaces (later, under this item); editing,
  overwriting, moving or deleting existing Drive files; the downstream organization's own Google account,
  OAuth app and folders (private copy, R13); sharing with other people (005); editing
  Google Docs in place.
- **Depends on:** 001 (US3), 010 (OAuth sign-in for tool sources).
- **Governed by:** C-02, C-06, C-13; Q12 (no service presets in code: Drive is a tool
  source configured by the owner).
- **Spec dir:** specs/006-workspace-knowledge-sources/
- **Notes:** In 001 these are reachable only through live tools (spec.md clarification, V9).
  **Planned 2026-11-15 (owner):** Drive first, as indexing; the owner has a project that
  needs it. Generic Drive support lives in this repo; the downstream organization's configuration
  lives in the private copy (R13). ~~Next: `/speckit-specify`.~~
  **Specced 2026-11-15:** [spec](../../specs/006-workspace-knowledge-sources/spec.md), 4
  stories (add files P1, keep in step P1, folders P2, live Drive check P3), FR-001–FR-018,
  SC-001–SC-007; then US5 (P2) create documents in Drive, FR-019–FR-025, SC-008–SC-009
  (owner, same day). Owner decision: files that appear later in a selected folder are proposed
  and wait for confirmation (FR-010). Lifts 001 FR-007's "live tools only" for Drive; Drive
  links stay refused as web sources. ~~Next: `/speckit-plan`.~~
  **In progress (2026-11-15):** plan (#94) and 65 tasks (#95) merged. PR1 (T001–T014):
  a fake Google Drive MCP server, the `drive` source kind and `drive_*` tables (migration
  0009), owner-scoped repos, and the model-free Drive client. ~~Next: PR2 (US1, add files).~~
  PR2 (#97, add files), PR3 (#99, keep in step), PR4 (#100, folders and pending
  additions) and PR5 (#101, Save to Drive) merged: T001–T050. **Q14:** the owner reviewed
  #100 after merging it, in a recorded comment
  ([#100 comment](https://github.com/decision-crafters/Persona-Studio/pull/100#issuecomment-6897096160),
  2026-11-15); a post-merge review, recorded here as the non-author review for its
  approval behaviour (pending additions wait for the owner's confirmation). ~~PR6
  (T051–T053, persona proposals for Drive documents) needs the owner's Q14 review before
  merge. Next: PR7 (US4 live check, threat rows, docs).~~ PR6 (#102, persona proposals)
  merged: T051–T053. **Q14:** the owner's post-merge review of #102 is a recorded comment
  posted on #101's thread; its text names #102's behaviour (propose, approve, Save)
  ([comment](https://github.com/decision-crafters/Persona-Studio/pull/101#issuecomment-6905357684),
  2026-11-16). PR7 (#103, T054–T064: live-tools test, threat rows DR1–DR10 closed with
  removal checks, docs) merged 2026-11-17; its Q14 review is on #103 itself
  ([#103 comment](https://github.com/decision-crafters/Persona-Studio/pull/103#issuecomment-6905707414),
  2026-11-15). Remaining: the owner's live check (L1–L11, T055), its results (T056,
  T057's date) and T065 (roadmap → implemented, then debrief). **Follow-up (owner,
  2026-11-16):** the concurrent-call gap in the memory proposal tool is a separate PR
  with its own Q14 review.
  **Implemented 2026-11-19:** the live check ran on production once the owner joined the
  Workspace Developer Preview, signing in through the deployment-wide OAuth client (010
  follow-up, #122). L1–L8 and L10 pass; L6 first failed (Google still returns a trashed
  file, flagged) and passed after #123; L9 recorded (CSV converts, but spreadsheets stay
  off until a Markdown-table-to-CSV path exists, a follow-up). Guide row "Tested: Yes,
  2026-11-19". ~~Before verified: the debrief's findings.~~ **Verified 2026-11-19 (owner):**
  spreadsheets (indexing Sheets and saving a reply as a Sheet, which needs a
  Markdown-table-to-CSV path) become a follow-up under 006; 65/65 tasks, no diagnostics.
  Optional follow-up: the unreproduced report of a Drive source that disappeared before
  sign-in.

### 010 — OAuth sign-in for tool sources [status: verified]

- **Description:** connect MCP servers that only offer an OAuth sign-in, not a fixed header
  token, so more official servers work without a bridge.
- **Outcome:** the owner connects an OAuth-only remote MCP server from the Tools tab, it
  stays connected through token expiry, and sign-out removes access. Tools and approvals work
  exactly as for header-token sources, and every new risk (threat-model rows T1–T11) is closed
  by a test with a removal check.
- **Scope (in):** MCP authorization flow (protected-resource and authorization-server
  discovery, automatic registration, PKCE and state, callback, refresh, RFC 7009
  revocation); one shared sign-in per MCP server across personas, with permissions per
  persona; one auth method per source; an owner-entered client ID and secret when automatic
  registration isn't offered; tokens encrypted and covered by `secrets:rotate`; every OAuth
  request through the 009 guarded outbound path.
- **Scope (out):** OAuth for model providers; multi-user (005); service presets in code
  (Q12); stdio servers; separate sign-ins to one server per persona.
- **Depends on:** none.
- **Governed by:** C-02, C-06, C-11.
- **Spec dir:** specs/010-oauth-tool-sources/
- **Notes:** ~~Previously listed as needing 001 (US3 tool sources), 009 (credential storage, key rotation,
  outbound rules), R11.~~ Revised 2026-11-12 (owner): 010 built only on parts that were
  already finished when it was verified: 001 US3 (tool sources), 009's credential storage,
  key rotation and guarded outbound path, and stage R11 (write tools behind approval). It
  does not wait for 001 or 009 as a whole, so the dependency field is now "none". The spec dir holds
  spec, plan, research, data model, threat model T1–T11, contract, quickstart, and 50 tasks
  in 6 PRs. Added 2026-11-07 with the Q12 revision; specced the same day. Owner
  clarifications 2026-11-07: shared sign-in per MCP server, one auth method per source,
  owner-entered clients in scope. No new dependency. Each PR changes tool behaviour, so it
  needs the owner's recorded comment review (Q14). **Order (owner, 2026-11-07): next,
  before R5, R6 and R12**, so the R12 guide can list OAuth servers as supported at release.
  **Implemented 2026-11-07** in PRs #35–#40 (foundation, US1 sign-in with revocation, US2
  renewal and reconnect, US3 sign-out, US4 owner-entered client, polish). Threat-model rows
  T1–T11 moved into 009's threat model, all closed with removal checks. The "Connecting MCP
  servers" guide's OAuth section is in `docs/connecting-mcp-servers.md`. Debrief
  2026-11-07 (`roadmap-reviews/`): outcome and scope met. **Owner's review passed
  2026-11-08** (`reviews/implementation.md`, #41), after one Medium and three Low fixes in
  #41 (sign-out during a refresh, required `iss`, a refresh time limit below the lease,
  capped metadata reads). Behaviour change beyond 010, accepted by the owner: an approved
  call whose source can't open (any source, header tokens included) is recorded as failed
  instead of staying "approved" (#37). Becomes `verified` after a manual check against one
  real provider (quickstart; debrief F2). **Verified 2026-11-08** against Notion's MCP
  server on the owner's deployment (`specs/001-grounded-persona-chat/checklists/r6-release-check.md`):
  sign-in with automatic registration and an approved read call pass. Sign-out sent the
  revocation and deleted the app's tokens; Notion still listed the connection afterwards,
  and its revocation can't be observed from outside (its admin docs treat tokens and the
  connection record separately). The owner accepted that row as "app side verified;
  provider behaviour not observable" and removed the Notion connection by hand. One UI
  follow-up, fixed after the check: a user message's time changed when a card was
  approved. (A second suspected one, landing on the chat after consent, was not a bug: the
  logs show the callback returned to the Tools tab.)
  **Follow-up (owner, 2026-11-19):** a deployment-wide OAuth client for one sign-in server
  that can't self-register (`TOOL_OAUTH_CLIENT_ISSUER`, `TOOL_OAUTH_CLIENT_ID`,
  `TOOL_OAUTH_CLIENT_SECRET`; docs/connecting-mcp-servers.md "A deployment-wide app"). It
  is keyed by issuer, with no provider named in code (Q12), and its values live only in
  the deployment's environment (R13, C-13). Prompted by Google's Drive MCP server, which
  has no dynamic registration. A shared app for other people's accounts (005) would still
  need Google's app verification for restricted scopes.

### 009 — Security hardening and release readiness [status: verified]

- **Description:** a written security review and threat model for the first public
  release, with a test for every risk, plus the release inventory and review record.
- **Outcome:** write tools (R11) can be enabled and the foundation released with each
  known risk either closed by a passing test or accepted by the owner in writing, for the
  private phase; any public release also needs the rows deferred to R12 (L2, history)
  closed, checked by `threat-model:status --release` (owner, 2026-11-15, see Q10).
- **Scope (in):** outbound requests (SSRF, DNS rebinding, IP pinning), owner-only access,
  secret encryption and key rotation, approval and at-most-once rules for write tools,
  planted instructions in documents, tool results and memory, upload limits, deletion and
  logging; file/history inventory (history rewrite: R12, with L2) and secrets scan;
  licence and dependency review.
- **Scope (out):** service-specific connector configuration (R13); multi-user (005).
- **Depends on:** 001 (R3 and R4).
- **Governed by:** C-02, C-06, C-11, C-13.
- **Spec dir:** specs/009-security-hardening/
- **Notes:** [Spec](../../specs/009-security-hardening/spec.md). The release decision is
  `threat-model.md` (~~50~~ 63 rows on 2026-11-12); there are 88 tasks, test-first, and the write-tool review
  record (T078) comes last. Gates R11 and R12; resolves Q8. The author of the code under review is not
  the reviewer (constitution). Owner clarifications 2026-11-07: the owner's recorded PR
  review counts as the non-author review while the code is agent-written (Q14); encryption-key
  rotation is built before release, not accepted as a risk; the history review covers this
  repo's full history~~, plus the published tree if Q10 picks a fresh repo~~ (Q10 resolved
  2026-11-11: keep this repo and rewrite its history before going public; revised the same
  day: the repo stays private for now and going public waits for the demand gate). No hardening code
  until the owner reviews the spec (handoff §4).
  **Progress (2026-11-07):** (1) Built in PRs #21–#25, #27, #28 and the part 8 PR
  (write-tool gate). Every closed row has a test shown to fail with its control removed
  (`reviews/removal-checks.md`). (2) Threat model: 46 rows closed and 2 accepted (I4, D4).
  L2 stays open for history: author emails and a deploy URL in 2 commits, ~~pending
  **Q10**~~ waiting on the history rewrite step in the R12 checklist (Q10 resolved
  2026-11-11). P7 is deferred to R11. (3) Release checks run in CI
  (`.github/workflows/security.yml`): secrets scan, licence check and dependency audit.
  (4) **Review passed (2026-11-07):** the owner's comment reviews of #27 and #29 are
  recorded in `reviews/write-tools.md`; R11 is unlocked. (5) **Remaining:** ~~Q10, which
  decides L2 (history).~~ L2 (history), waiting on the history rewrite step in the R12
  checklist (Q10 resolved 2026-11-11).
  **Progress (2026-11-12):** `pnpm threat-model:status` reports 63 rows: 60 closed, 2
  accepted (I4, D4), 1 open (L2). Rows I6–I8 (safe Markdown replies) were added and closed
  in #54. 012's rows SR1–SR14 are not merged in yet (012 T062). Open tasks: T079 (quickstart
  S-V1–S-V11), T080 (roadmap update to `implemented`), T081 (threat-model status must exit
  0, which needs L2 closed, so it waits on a future public release under the revised Q10).
  **Progress (2026-11-15):** `pnpm threat-model:status` reports 77 rows (SR1–SR14 merged in
  #70): 74 closed, 2 accepted (I4, D4) and L2 **deferred to R12** by owner decision
  2026-11-15 (see Q10). L2 is a publication risk that doesn't arise while the repo stays
  private, so the 009 check now exits 0, while the release check (`--release`) still blocks
  on L2 until the history rewrite before any public release. T079 is done: S-V1–S-V11
  recorded in `checklists/009-validation.md` (#79), with S-V6's chat-limit message fixed in
  #80 (#81). ~~Remaining: T081 (now runnable: status exits 0, then the debrief) and T080
  (roadmap → `implemented`).~~
  **Implemented (2026-11-15, T081 and T080):** `pnpm threat-model:status` exits 0 (T081);
  `--release` blocks on L2 as designed. Debrief:
  [debrief-2026-11-15T0220](../../specs/009-security-hardening/roadmap-reviews/debrief-2026-11-15T0220.md)
  (proceed with updates, no must-address; its wording findings F1–F3 are applied in this
  revision). Evidence: [threat model](../../specs/009-security-hardening/threat-model.md),
  [write-tool review record](../../specs/009-security-hardening/reviews/write-tools.md),
  [removal checks](../../specs/009-security-hardening/reviews/removal-checks.md),
  [validation S-V1–S-V11](../../specs/009-security-hardening/checklists/009-validation.md),
  the release inventory (`pnpm release:inventory`, `release/inventory.md`) and the CI
  security workflow. Tasks 88/88. Q8 resolved.
  **Verified (2026-11-15, owner):** recorded after the debrief and a consistent
  verify-readiness check (tasks 88/88, dependency 001 satisfied, no diagnostics). Verified
  covers the private phase; R12's `--release` check still blocks on L2 until the history
  rewrite before any public release.

### Research and writing

### 007 — Research runs [status: verified]

- **Description:** A persona researches one question with web search and page-reading
  tools over several steps and returns a cited research brief.
- **Outcome:** an owner gets a cited brief within minutes, can keep individual sources
  as persona knowledge with one approval each, and runs never exceed their limits.
- **Scope (in):** start/stop runs, visible steps, captured pages, cited brief, per-run
  limits, promote sources to knowledge with approval, durable runs, run history; save a
  brief to Google Drive through 006's Save to Drive, a write behind the approval card
  (C-11; owner, 2026-11-19); an optional source finder and fallback reader (US5, C-08),
  each behind its own run grant (C-11).
- **Scope (out):** several personas researching together (003), images/video, non-English;
  saving to Notion (011; owner, 2026-11-19).
- **Depends on:** 001 (US3 live tools).
- **Governed by:** C-01, C-02, C-06, C-08, C-10, C-11 (research run grants).
- **Spec dir:** specs/007-research-runs/
- **Notes:** Builds the durable run engine itself (C-10). Artifacts: research briefs are
  stored as artifacts (011, added 2026-11-07). Defaults chosen while the owner was undecided are listed in the spec's
  Clarifications and can be revisited with `/speckit-clarify`.
  Plan (2026-10-24): `plan.md` starts with the one-day spike (research R1); tasks wait for
  the spike result and for R3. Run-scoped search grants are recorded in the plan's
  Complexity Tracking (research R4).
  **Tasks (2026-11-15):** `tasks.md` has 73 tasks; the research R1 spike is T001 and gates
  everything after T002 (owner decision). Spike check 6 is already answered: Tavily and
  Firecrawl mark their tools read-only, so the run grant is needed only for services that
  don't. Spec amended the same day (owner, option A): US5 (P3) adds an optional source
  finder (`tavily_research`, `firecrawl_agent`) and fallback reader (FR-014, FR-015,
  SC-007, research R14). New dependencies still need the owner's approval at T001 and T003.
  **Artifacts (owner, 2026-11-15):** the brief is the persona's own report, written only
  from verified notes; a vendor's research text is never used. 007 does not depend on 011:
  its data model leaves an artifact hook (011 links a finished brief by `run_id`, as 008
  does), which satisfies 011's note that 007 leaves room for artifacts.
  **2026-11-17:** PR0 (#109) records the T001 spike: GO with conditions; the
  required `ai` and `@vercel/queue` upgrades landed in #107. T001 stays open until checks 2
  and 8 run against the owner's live connections. Paused behind 002 (roadmap 1.21.0).
  **2026-11-19:** checks 2 and 8 passed live, from workflow steps through the owner's
  OAuth sources (real Tavily search; Firecrawl agent started with an explicit credit cap and
  polled across a durable sleep), with no token in the event log. T001 done: **GO**, with
  the model-reference rule (condition 3) applied from PR2. 007 resumes; 003's
  implementation waits for 007 PR2. **In progress 2026-11-19:** PR1a (schema, repos,
  budgets, snapshot helpers; migration 0012) keeps `runs` generic so 003 shares it. PR1b
  (packages, `withWorkflow`, the Vitest workflow project) waits for the owner's install
  approval.
  **Implemented 2026-11-21** (owner decision): PR1–PR8 merged (#126–#156), 73/74 tasks.
  Built: runs, live steps, cited briefs with verified quotes, the run grant (Q14 #133),
  source proposals (Q14 #145), history and delete, limits, failure handling, the 60 s
  hard stop, Save to Drive, and US5's fallback reader and source finder. Threat rows
  RR1–RR12 closed with removal checks; live checks V1–V5, V7, V8 passed on production
  (`checklists/validation.md`). **Open:** the reader and finder grants stay off until the
  owner's Q14 reviews on #154 and #155; then T073 (the V11 browser test) and the live V11
  and V12 checks. `verified` waits for those, the debrief and verify-readiness.
  **Debrief 2026-11-21** (`roadmap-reviews/debrief-2026-11-21T1711.md`, ⚠️ proceed with
  updates): F1 and F2 applied in 1.25.0 (#159); F4, the live checks V6, V11 and V12, passed
  (#160); F3, SC-002 amended to the by-construction guarantee (owner); F5, approval pauses
  are first delivered by 003 (owner; note on C-10). Next: verify-readiness, then the
  owner's verified call.
  **Verified 2026-11-21** (owner decision): verify-readiness consistent (74/74 tasks, 001
  satisfied, no diagnostics) after #161; evidence: the debrief with F1–F5 resolved, unit,
  integration, workflow and e2e tests (including V11), threat rows RR1–RR12 closed with
  removal checks, V1–V12 passing live or in automated tests (`checklists/validation.md`),
  and the owner's Q14 reviews on #133, #145, #154 and #155. Not tried live: saving a brief
  to Drive (automated tests only). Follow-up: a page read by the fallback reader titles it
  from its first heading, without the site's name.

### 008 — Book writing [status: specced]

- **Description:** Books with chapters drafted by an author persona from research briefs,
  knowledge, or a story bible; every draft and bible change is a proposal the owner approves.
- **Outcome:** an owner can go from a research brief to an accepted, cited nonfiction
  chapter in about 15 minutes, keep version history, and export the book as Markdown;
  fiction drafts are checked against the story bible.
- **Scope (in):** books, outlines, chapter drafts and revisions as proposals, version
  history, Markdown export, story bible with continuity flags, characters from personas.
- **Scope (out):** publishing, covers, EPUB/PDF/Word export, sharing with other people (005).
- **Depends on:** 007, 001.
- **Governed by:** C-01, C-02, C-04, C-09.
- **Spec dir:** specs/008-book-writing/
- **Notes:** US4 (several personas) depends on 002 rooms and 003. Nonfiction from research is P1, fiction with a story bible P2, co-writing P3.
  Chapters are stored as artifacts (011, added 2026-11-07). The 011 `book_chapter` hook
  (`type` / `origin` / `origin_ref`, `createArtifactVersion`) is on `main` since 011 PR4
  (#186). 011 is not added as a formal Depends-on entry until it is verified, so this
  item does not show as blocked.
  **Plan and tasks ready 2026-11-22:** [spec](../../specs/008-book-writing/spec.md) remains
  Draft; added plan, research (R1–R11), data model, contracts, quickstart, reviews
  checklists, and 63 tasks in 7 PR slices (PR3, PR5, and PR6 need a Q14 review).
  Implementation defaults PQ1–PQ11 are listed in the plan as recommended defaults for
  review, not as owner-ratified decisions. Scheduled chapter drafting (012) is out of
  scope for v1 (PQ7).

### 011 — Artifacts [status: in-progress]

- **Description:** An Artifacts page where personas save the outputs they generate —
  Markdown, PDF, files produced by write tools, research reports (007) and book chapters
  (008) — listed by persona and type.
- **Outcome:** an owner can find, open, download and delete everything a persona produced,
  see the sources and citations behind each item, and compare its versions.
- **Scope (in):** artifact list by persona and type; open an artifact with its sources and
  citations; version history; download; delete (real deletion, as in 009); saving or
  changing an artifact through a tool is a write and stays behind an approval card (C-11,
  R11); a data model that 007 reports and 008 chapters can store into; save an artifact
  (a research brief, a book chapter) to a connected Notion tool source, a write behind
  the approval card (C-11; owner, 2026-11-19).
- **Scope (out):** sharing with other people (005); publishing; ~~editing artifacts in place
  beyond creating a new version (_to be defined_ when specced).~~ mutating an existing
  version in place (in-app text edits are allowed and always create a new immutable
  version; owner, 2026-11-21).
- **Depends on:** 001 (R11 write tools and storage).
- **Spec dir:** specs/011-artifacts/
- **Notes:** Added 2026-11-07 (owner). ~~007 and 008 depend on it, so their data models
  should leave room for artifacts.~~ 008 still plans to store chapters as artifacts; 007
  does not depend on 011 (owner, 2026-11-15: 007 leaves an artifact hook by `run_id`).
  Not part of the first release unless the owner decides otherwise. ~~Spec dir to be
  created when specced.~~
  **Specced 2026-11-21:** [spec](../../specs/011-artifacts/spec.md) and docs PR #165
  (spec, plan, research, data model, contracts, quickstart, tasks). Owner decisions
  2026-11-21: in-app text edits always create a new immutable version; files enter
  Artifacts only through the product's own proposal tools or an explicit "Save to
  Artifacts" action (no automatic capture of other write-tool outputs); Save to Notion
  for PDF or other binary artifacts creates a summary-and-metadata page, not the file
  itself, still behind the approval card; only a Notion tool source attached to that
  persona can be a target; deleting a research run keeps the brief artifact and its
  citations (the run link is cleared); v1 stores, previews and downloads existing PDFs
  and does not generate them. A reserved `skill_run` artifact origin and nullable skill
  metadata leave room for 013 (Q19). ~~Q19 stays open until 013 is specced.~~
  **Q19 resolved 2026-11-21 (owner)** when 013 was specced (see 013 and Q19).
  **In progress (recorded 2026-11-25, reconcile):** PR1–PR4 are merged (the last is #186,
  research briefs and chat replies saved as artifacts), with the artifact-proposals Q14
  review recorded; 45 of 58 tasks are done. Remaining: US5, Save to Notion
  (T045–T053, needs a Q14 review), and polish T055–T058 (threat rows AR1–AR8, full CI,
  live Notion checks L1–L5, a C-13 fixture check).

### 012 — Scheduled persona runs [status: verified]

- **Description:** let the owner put a persona on a schedule, so it does recurring or
  goal-directed work while the owner is away. Later, groups (rooms) can be scheduled too.
- **Outcome:** scheduled personas run unattended and safely: (1) each scheduled time runs
  at most once, with no catch-up bursts, and crashed runs never block a schedule; (2) every
  tool call pauses with a deadline in a Runs inbox, with optional per-schedule pre-approval
  of read tools; (3) cost is bounded (turn cap, daily cap, its own rate limit, auto-pause);
  (4) each run ends in a named state with a reason; (5) the persona knows its schedule and
  continues from its previous run, can propose schedules for the owner to accept, and can
  work toward a goal bounded at 1–20 runs; (6) results reach the owner through an optional
  signed webhook.
- **Scope (in):** schedules (cadence presets in an IANA zone, approval deadline, daily cap,
  Run now); a secret-protected tick for Vercel and self-hosting; runs as fresh
  conversations with grounding and citations; the Runs inbox, sidebar count and run banner;
  per-schedule read pre-approval (C-11 amendment, ~~pending review~~ in force since #72); run awareness and
  continuity (`record_run_notes`); self-scheduling proposals (`propose_schedule`); goal
  mode; signed webhook delivery; threat-model rows SR1–SR14.
- **Scope (out):** built-in email or push; group schedules until rooms (R7) ship (the model
  reserves a room target); research runs on a schedule (after 007); service presets in code
  (Q12).
- **Depends on:** 001, 009, 010.
- **Governed by:** C-02, C-11 (~~pending amendment~~ as amended, #72), C-12, C-13; constitution IV, VII.
- **Spec dir:** specs/012-scheduled-runs/
- **Notes:** Depends on 001 for chat, citations and approvals; on 009 for the threat model, rate limits, secrets and guarded outbound; and on 010 for reconnect state. The spec dir holds spec, plan, research R1–R17 (an external gap analysis of
  agent schedulers), data model, contracts, threat-model rows SR1–SR14, quickstart Q1–Q21,
  and 86 tasks in 10 PRs (84 in scope after T020 and T058 were struck, 2026-11-15). Owner decisions 2026-11-11: pre-approval of read tools per
  schedule; build now, before R12's remaining items (stage R14); personas now, rooms later;
  webhook delivery in scope; all four awareness levels, including goal mode.
  The database is the source of truth, with one tick every 15 minutes, which works on
  Vercel's Hobby plan (runs up to about 30 minutes late there). No new dependency.
  **In progress (2026-11-12):** the spec (#57), PR1–PR8 (#58–#65), PR9a (#66), the review
  fixes (#67) and PR9b (#68) are merged. **Owner's Q14 review recorded (2026-11-12)** on #62
  (per-schedule read pre-approval), #63 (run awareness), #65 (proposals and goal mode) and
  #67 (the fixes), based on Openpersona's independent review; Grok App didn't reply to relay
  [internal ref]. One defect was found and fixed in #67. ~~Pre-approval still ships switched off
  until T048 records the review as passed and turns it on; the C-11 amendment takes effect
  then.~~ T048 (#72) recorded the review as passed and turned pre-approval on; the C-11
  amendment is in force and SR5 and SR6 are closed.
  **PR10 (2026-11-12):** PR10a (#70) moves SR1–SR14 into 009's threat model (SR8 and SR9
  removal-checked; the status script now reads two-letter row IDs) and records SR-A1 (run
  lateness, signed by the owner) and SR-A2 (pre-approval arguments, accepted on #62); `pnpm threat-model:status` then blocks on L2,
  SR5 and SR6 only. PR10b (#71) documents scheduling in `docs/deploy.md` and the README,
  with a screenshot (T060, T061), and lets the tick accept GET for Vercel's legacy `crons`
  fallback. ~~Remaining: T048 (record the passed review and turn pre-approval on, which closes
  SR5 and SR6), T038, T063 (quickstart Q1–Q21), T064 (live check on the owner's
  deployment), T065.~~
  **2026-11-14:** #73 adds T038 (a reason-sentence test against the contract) and T080
  (goal met, then re-enabled, end to end; the outcome now reads "Goal met on run N" as the
  contract says) and the debrief `roadmap-reviews/debrief-2026-11-14T0900.md` (proceed with
  updates). #74 keeps Playwright results when CI fails. ~~Tasks 81/86. The debrief's
  blockers to verified: the private deployment name in three 012 files (C-13), no live run
  yet (T063 quickstart Q1–Q21, T064 live check on the owner's deployment, which needs
  `CRON_SECRET`), and 009 not verified (L2 open). T020 and T058 stay deferred by their own
  text. T065 continues with each status change.~~
  **2026-11-15:** the debrief's blockers are resolved except 009. #77 removed the private
  deployment name (C-13). #79 recorded quickstart Q1–Q21 (T063). #84 and #86 recorded the
  production live check (T064): a once-schedule run by Vercel's own scheduler (23:15:23
  UTC) completed with a cited answer, and an approval-needed run (Cloudflare Docs read
  tool, 00:45:23 UTC) waited, was approved from the Runs inbox and completed. The live
  check surfaced three fixes: owner sign-out (#82), a plain message for an empty one-time
  date (#83) and one citation chip per source (#87). T020 (queue consumer) is struck as not
  needed for now, and T058 (room target) moves to rooms (R7/002), both by owner decision
  2026-11-15. This update is T065. Tasks: 84 of 84 in scope. ~~012 still depends on 009 being
  verified; with L2 deferred to R12 (Q10, 2026-11-15) that is now reachable in the private
  phase.~~ 009 was recorded verified in 1.17.1 (#90).
  **Implemented (2026-11-15):** second debrief
  [debrief-2026-11-15T0300](../../specs/012-scheduled-runs/roadmap-reviews/debrief-2026-11-15T0300.md):
  the three earlier must-address findings are resolved (C-13 scrub #77; live run #84, #86
  and quickstart #79; 009 verified #90); no must-address findings. Its F2 is applied:
  `spec.md` goal-mode test now reads "Goal met on run 2", matching the contract and UI.
  Verify-readiness consistent (84/84, 001, 009 and 010 satisfied, no error diagnostics).
  **Verified (2026-11-15, owner):** recorded after the debrief and verify-readiness. Covers
  the private phase; R12's `--release` check still blocks on L2.

### Skills

### 013 — Persona skills with sandboxed execution [status: specced]

- **Description:** Owners install skills in the open Agent Skills format
  (https://agentskills.io: a folder with a SKILL.md, plus optional scripts, references and
  assets) and attach them to personas. The persona sees each skill's
  name and description and loads the full instructions on demand. Skills with scripts
  actually run in a hosted, isolated sandbox started from the web app, so a user needs no
  computer, desktop app or local CLI of their own.
- **Outcome:** an owner can install a skill from a GitHub URL or a ZIP upload, review its
  full text on an approval card, switch it on per persona, and have a persona run its
  scripts in a sandbox from the browser, with the output and any files coming back into
  the chat. Files may also be saved as 011 artifacts only through a proposal or an
  explicit "Save to Artifacts" action, using the reserved `skill_run` origin (Q19;
  owner, 2026-11-21).
- **Scope (in):** conformance with the Agent Skills specification (frontmatter fields,
  folder layout, and its three loading stages: discovery by name and description,
  activation of the full SKILL.md, execution of bundled scripts), so a skill written for
  another compatible client runs unchanged; skill import (GitHub URL, ZIP); per-persona on and off; on-demand
  loading; version pinning; an install approval card that shows the full skill text; a
  hosted, isolated sandbox per run; sandbox guardrails: the first code run of a skill
  waits behind an approval card (C-11), no network unless the skill declares it and the
  owner allows it (see Q20), no secrets or credentials passed into the sandbox, a short
  timeout and per-run limits, and the sandbox destroyed after the run; output files
  returned to the chat; when a run hits a problem, a draft GitHub issue (reproduction, run
  ID, sandbox and runtime versions, the failing step's output) filed only behind the
  owner's approval card, never automatically, to the skill's home repository for a skill
  defect or to this project for a sandbox or runner defect, with the owner choosing when
  the cause is unclear (owner, 2026-11-21); a threat-model update covering prompt injection from skill text
  and supply-chain risk from installed skills; code-execution changes need a Q14 review.
- **Scope (out):** a public skill marketplace; sharing skills with other users (005);
  long-lived or always-on sandboxes; in-browser WASM execution (Pyodide, WebContainers)
  as a later option; a coding-agent harness inside the sandbox in v1 (Q22; deferred);
  letting a skill script call the persona's tools in v1 (Q21).
- **Depends on:** 001, 009 (security).
- **Governed by:** C-02, C-06, C-11, C-13; Q14 for code-execution changes.
- **Spec dir:** specs/013-persona-skills/
- **Notes:** Added 2026-11-21 (owner). The owner sees hosted sandbox execution from the
  browser, with no computer of the user's own, as a key differentiator. ~~Whether output
  files are stored as 011 artifacts is open (Q19); 013 does not hard-depend on 011 until
  that is decided. 011 (specced, #165) reserves a `skill_run` origin and nullable skill
  metadata for this question; Q19 stays open.~~ **Q19 resolved 2026-11-21 (owner):**
  files always return to the chat; they are persisted as 011 artifacts only via
  `propose_artifact` or "Save to Artifacts" with `origin = skill_run` and skill
  metadata; no auto-capture. 011's reserved hook is used; chat delivery still works
  if 011 is not yet implemented. Chat delivery does not hard-depend on 011; the
  reserved `skill_run` artifact hook is used only on an explicit save (Q19).
  **Test skills (owner, 2026-11-21; Relay [internal ref] and [internal ref]):** test skills must be
  real skills from real GitHub repositories, not hypothetical skill types. (1) AnimSpec
  (npm `animspec`), the first dogfood skill: Node 22 with a native canvas module, model-
  written JSON validated against a schema, frame files out, and a byte-identical
  guarantee that gives a pass/fail check (compare frame hashes within the same processor
  type). Being the owner's own library, it is a friendly test, so foreign skills follow
  quickly. (2) `xlsx` from github.com/anthropics/skills: Python (openpyxl, pandas), data
  files in and out, and a recalculation step that runs LibreOffice headless and reports
  formula errors by count. (3) `docx` from the same repository: Node and Python in one
  skill, pandoc, binary output, and a pipeline that can run with the network off, which
  makes it the network-policy test. Check each third-party skill's license before
  bundling any of it; testing against a clone does not redistribute it.
  ~~**Sandbox (recommended, awaiting owner; Q18):**~~ **Sandbox (Q18, resolved 2026-11-21, owner):** Vercel Sandbox, because Persona Studio
  already deploys there (one account, one bill, no cross-cloud calls). Cost estimate
  from Vercel's published Sandbox pricing (checked 2026-11-21): a 2-minute run with
  1 vCPU and 2 GB is about $0.002, and a 5-minute run with 2 vCPUs is about $0.01 on
  Pro, so about $2 to $10 per 1,000 runs; Hobby includes 5 CPU hours and 420 GB-hours a
  month. Railway sandboxes were compared the same day and came out about two to three
  times more for this memory-heavy, short-lived workload.
  **Competitive context (checked 2026-11-21):** LobeHub (LobeChat) added SKILL.md skills
  in February 2026 and has a large public marketplace. Script execution there appears
  tied to server or desktop agents bound to a directory.
  ~~Spec dir to be created when specced.~~
  **Specced 2026-11-21:** [spec](../../specs/013-persona-skills/spec.md) and docs PR #168
  (spec, plan, research, data model, contracts, quickstart, tasks). Owner decisions
  2026-11-21, confirming every recommended default: Q18 Vercel Sandbox (deny-all,
  persistent false, destroyed after each run); Q19 files return to chat and persist as
  011 artifacts only on explicit save (`origin = skill_run`); Q20 no network unless the
  skill declares hosts and the owner approves that exact allow-list (default deny-all,
  including DNS); Q21 skill runs cannot call persona tools in v1; Q22 Option A (Persona
  Studio drives; the sandbox only executes commands; a harness is deferred); failed-run
  issues are filed through a connected GitHub write tool source, recognized by tool
  names, behind an approval card, prepare/confirm at-most-once, with no token in the
  sandbox.

### 014 — Persona generator [status: specced]

- **Description:** The owner starts from a prompt describing a persona they want,
  or pastes a prompt they already have. A preinstalled Persona workshop room
  (built on 002 Rooms and 003 persona-to-persona runs) opens with a builder
  persona plus creative helpers — one that sparks ideas, one that does a reality
  check, and one that checks consistency. They interview the owner and each other
  in rounds until every workshop member and the owner accept the draft, with a
  round limit. The same builder and generator prompt also work in a one-to-one
  chat, without the room.
- **Outcome:** the draft appears on an approval card; nothing is saved until the
  owner approves a valid draft. A draft is valid only when the existing persona
  parse succeeds and lists nothing as unsupported. Approving creates a normal
  private persona from the existing structured fields, with overflow into
  knowledge files, and no new free-form instructions field.
- **Scope (in):** starting a workshop from a prompt; preinstalled synthetic
  workshop personas and room template; workshop runs that interview in rounds;
  member votes to accept or request changes; a standalone builder chat; an
  approval card the owner can edit, approve, or decline; create-on-approve of a
  valid draft, including optional Markdown or plain-text knowledge files on the
  same card; a `PERSONA_PROPOSALS_REVIEWED` gate that defaults to off; the
  owner's Q14 review of the approval and save path; validity defined as a clean
  parse with an empty unsupported list.
- **Scope (out):** a new free-form instructions or system-prompt field; revising
  or overwriting an existing persona in v1; a bulk importer or sync with an
  external prompt library; avatar generation; creating memories as part of the
  proposal; domain-specific or private workshop setups and private prompts
  (C-13); changing 002's member limit, 003's run engine, or the published
  persona-file limits; multi-user workshops (005); turning a room outcome accept
  into a persona create.
- **Depends on:** 002.
- **Governed by:** C-02, C-03, C-11, C-13; constitution IV (the owner approves
  every lasting change); Q14 for the approval and save path.
- **Spec dir:** specs/014-persona-generator/
- **Notes:** Added 2026-11-22 (owner). **Specced 2026-11-22:**
  [spec](../../specs/014-persona-generator/spec.md) (spec, plan, research, data
  model, contracts, quickstart, tasks). 5 stories (start a workshop from a prompt
  P1, approve a valid draft P1, knowledge overflow on the same card P2, standalone
  builder P2, recovery when contested or invalid P3), FR-001–FR-024, SC-001–SC-008,
  42 tasks in PR1–PR5, Q14 on PR3 only. Owner decisions 2026-11-22,
  confirming every recommended default: Q24 default 6 rounds (range 1–20, same as
  003; the owner may change the limit for a given workshop); Q25 at the limit,
  show the draft with disagreements and let the owner approve a valid one,
  decline, or start again; Q26 four synthetic seed personas (Workshop Builder,
  Spark, Ground, Continuity) and a Persona workshop template, seeded on first
  use, resettable; Q27 knowledge files on the same card; Q28 create-only, version
  origin `generator`; Q29 workshop tools limited to votes, `propose_persona`, and
  003's `report_goal_met` unless the owner later enables others. The prerequisite
  that 003 (room runs) be implemented on `main` is met; the workshop is a 003
  run. 003 is recorded here as a sequencing prerequisite, not under Depends on,
  ~~so this entry is not flagged blocked while 003 is still short of verified.~~
  **2026-11-25:** 003 was recorded verified (1.32.3).
  Public examples and seed souls are synthetic only (C-13).

### Design

### 015 — Design polish [status: implemented]

- **Description:** Fix what the 2026-11-22 design review found on the public pages and
  in the studio, against one written design reference.
- **Outcome:** a visitor can see what the product does and sign in without dead ends;
  studio lists, cards and navigation look consistent and use one accent and one creation
  path; internal ids, model ids and token counts aren't shown to the owner unless asked
  for; the fixes follow a written set of design tokens.
- **Scope (in):** public pages: the open-source links ([#187](https://github.com/decision-crafters/Persona-Studio/issues/187)),
  showing the product ([#188](https://github.com/decision-crafters/Persona-Studio/issues/188)),
  the sign-in page ([#189](https://github.com/decision-crafters/Persona-Studio/issues/189));
  studio: the Rooms list card ([#190](https://github.com/decision-crafters/Persona-Studio/issues/190)),
  persona library cards ([#191](https://github.com/decision-crafters/Persona-Studio/issues/191)),
  creation buttons and accent colours ([#192](https://github.com/decision-crafters/Persona-Studio/issues/192)),
  raw identifiers ([#193](https://github.com/decision-crafters/Persona-Studio/issues/193)),
  navigation, tabs, breadcrumbs and empty states ([#194](https://github.com/decision-crafters/Persona-Studio/issues/194));
  a design reference ([#195](https://github.com/decision-crafters/Persona-Studio/issues/195), Q30)
  and a code audit against it ([#196](https://github.com/decision-crafters/Persona-Studio/issues/196)).
- **Scope (out):** a new visual identity (this keeps the current look); per-persona
  theming changes beyond the tokens; new features.
- **Depends on:** none.
- **Governed by:** C-13 (any screenshot or demo uses synthetic personas only); the
  accessibility rules in AGENTS.md (4.5:1 contrast, no serious or critical axe violations).
- **Notes:** Added 2026-11-24 from triaging the open issues. The bugs (#187, #189, #190,
  #191) are small and can go first as their own PRs, before a spec; the enhancements wait
  for Q30. #187 (landing links and open-source claims) is handled in the R12 release
  path (#215). **Specced 2026-11-25** after Q30 (adopt DESIGN.md):
  `specs/015-design-polish/`, with five stories:
  - US1, `DESIGN.md` with tokens and a CI design check;
  - US2, the audit (#196);
  - US3, one accent and one creation path (#192);
  - US4, friendly names (#193);
  - US5, the #194 bundle.

  Already fixed: #187 (#215), #189 (#237), #190 and #191. The format's linter would be a
  new dependency (owner approval); until then the check is an in-repo script.
  **Planned 2026-11-25:**
  - plan, research R1–R12, contracts and quickstart P1–P14;
  - tokens in DESIGN.md front matter generate `app/design-tokens.css` (one source);
  - `pnpm design:check` in CI (sections, references, WCAG contrast, generated file in
    sync, no new hardcoded colours) with an in-repo YAML-subset parser (no new
    dependency; `@google/design.md` 0.4.0 would add `unified`, `remark` and `yaml`);
  - `pnpm design:audit` matches hardcoded values to tokens by OKLab distance;
  - persona colour becomes `--persona-accent` only;
  - PR slices PR1–PR6.

  **Tasks 2026-11-25:** 61 tasks (T001–T061), tests first, in PR1–PR6:
  - Setup 2 and Foundational 10;
  - US1 8, US2 7, US3 6, US4 8, US5 16;
  - Polish 4.

  The MVP is US1 (DESIGN.md and the check, no visual change). 016 resumes after US3.

  **In progress 2026-11-25:** PR1 (T001–T020).
  - `DESIGN.md` at the root;
  - `pnpm design:tokens` generates `app/design-tokens.css`;
  - `pnpm design:check` runs in CI;
  - before-and-after screenshots of four pages are pixel-identical.

  **PR2 (T021–T027):**
  - `pnpm design:audit` and `audit.md`, with review items R01–R30;
  - 211 of 228 hardcoded values tokenised; 16 colours documented as exceptions;
  - new text, fill, border, overlay and identity-tint tokens;
  - a background merges only when it keeps its tint;
  - the hardcoded-colour check is on in CI.

  **PR3 (T028–T033):**
  - persona colour is identity only (no more `--primary` or `--ring` override), with readable avatar initials;
  - `lib/design/token-values.ts` is generated alongside the CSS;
  - one primary New persona button; Rooms is a link; Quick create is described;
  - 016 can resume.

  **PR4 (T034–T041):**
  - model display names in chat, the picker and Settings → Models;
  - model ids and token counts in a per-reply Details disclosure;
  - env-var names in "Details for self-hosting";
  - readable tool names in the research form (consent text unchanged, Q14);
  - uploads already keep their original names.

  **PR5 (T042–T057, #247), the #194 bundle:**
  - shared date helpers and the existing plural helper replace the hand-made ones;
  - breadcrumbs for Artifacts and research;
  - editor tabs switch without a server round trip, and Soul is reachable at 360px;
  - one name per owner message, the right empty states, and current help text;
  - the workspace block is a label, and persona rows are one line;
  - Research's Delete column and a disabled-Start hint (wording only, Q14);
  - Artifacts filters apply on change, and the room composer explains Send and Discuss;
  - new-persona hints with a neutral avatar, skeletons, and one tagline.

  Audit R10–R29 are fixed. R30, the 8–10px text, is a follow-up.

  **PR6 (T058–T060, #248):** README and AGENTS.md document the design commands, the quickstart records P1–P14, and the full CI set ran locally.

  **Implemented 2026-11-28** (owner merged #248; T061). PRs #240–#248 closed #192–#196.

  **Follow-ups from the owner's visual pass (2026-11-28, after 015 was recorded
  implemented; legacy #252–#257, moved here 2026-11-29):** Issue #6 (Runs page styling),
  Issue #7 (persona editor Danger zone and Save row), Issue #8 (text below the typography
  scale; 015 debrief F1, audit R30), Issue #9 (content widths), Issue #10 (Settings model
  names and picker), Issue #11 ("Grounded in 1 source" repeated). Open: fix them under 015
  (new tasks via `/speckit-converge`) or in a follow-up spec.

- **Spec dir:** specs/015-design-polish/

### 016 — Landing demo [status: implemented]

- **Description:** R12's landing demo: a short looping product video, a no-signup "Try
  it" sandbox with one synthetic persona, and a Deploy with Vercel call to action once the
  repository is public.
- **Outcome:** a signed-out visitor sees the product's promises (citations, honest
  refusals, approval cards, memory proposals, rooms) in under a minute, and can try a
  synthetic persona without an account, at no model cost and with no access to owner
  data.
- **Scope (in):** a 30–45 s silent looping video, regenerated from the repository on the
  mock model, ending with a room of three synthetic personas (rooms shipped in 002 and
  003); a sandbox with one docs-guide persona, suggested questions, citations, one
  read-only public tool behind approval cards, ~~the mock model only (Q15)~~ a scripted
  demo model with no provider and no token cost (Q15; the test mock is barred from
  production, 009 P8; research R1), nothing kept after a visit, ~~009 rate limits~~ rate
  limits on 009's fixed-window logic with their own counters table, per visitor and in
  total, and an owner switch to turn it off; a Deploy call to action shown only when the public repository address is set; 009
  threat rows for the sandbox.
- **Scope (out):** a real model in the sandbox (Q15); visitor accounts; more than one
  demo persona; uploads, memory, schedules or rooms in the sandbox; the release itself.
- **Depends on:** 001, 009 (security).
- **Governed by:** C-13; constitution III, IV, V and VIII.
- **Spec dir:** specs/016-landing-demo/
- **Notes:** Specced 2026-11-25 from GitHub #188 part 2. Part 1, the hero screenshot,
  shipped in #219. Defaults to confirm in `/speckit-clarify`: the demo tool server
  (Microsoft Learn MCP, with DeepWiki as a backup), the room segment using the shipped
  feature, and Deploy hidden until the repository is public. **Clarified 2026-11-25**
  (owner, 5 questions): the tool server is Microsoft Learn MCP, with no backup; limits are
  20 messages and 5 lookups per visitor an hour, and 500 messages and 100 lookups in total
  a day (env-configurable); visitors are keyed by a daily-salted IP hash (no raw IP, no
  cookie); a Settings switch, off by default; the sandbox lives on its own page, `/try`.
  **Planned 2026-11-25:** plan, research R1–R13, data model (one table,
  `demo_rate_counters`), contracts (`/api/demo/chat`, `/try` and the Settings switch, the
  video command) and quickstart D1–D15. The sandbox uses a scripted, production-safe demo
  model, since the test mock is barred from production (009 P8); FR-008 is reworded to
  match. Threat rows DM1–DM8. PR slices PR1–PR4. **On hold 2026-11-25 (owner):** tasks and
  build wait until the 015 design fixes land (at least US3), so the demo shows the
  polished interface. **Hold lifted 2026-11-28 (owner):** 015 is implemented, so tasks
  (`/speckit-tasks`) come next. **Tasks 2026-11-28 (#250):** 48 tasks (T001–T048), tests
  first, in PR1–PR4. `/speckit-analyze` found 11 issues (2 high), all fixed before
  building. The two high ones:
  - the video now walks the spec's six moments;
  - `setDemoEnabled` refuses to turn the demo on in Vercel production until threat rows
    DM1–DM8 close in PR4 (FR-017).

  **In progress 2026-11-28:** PR1 (T001–T020, T022), the sandbox server:
  - content, search and the scripted demo model (a plain function, no provider);
  - the visitor key, the limits and `demo_rate_counters` (migration 0023);
  - the switch and `/api/demo/chat`;
  - off by default.

  **PR2 (T021, T023–T031, #259):** `/try`, the Settings switch, and the approved Microsoft
  Learn lookup. Signed 10-minute approval tokens; `microsoft_docs_search` only, on
  `learn.microsoft.com` only; the result format was checked live.
  **PR3 (T032–T041, #260):** `pnpm demo:record` and the committed video (33.7 s, 2.5 MB,
  six moments, example data only), the landing page's "See it work" section, the Try it
  button while the demo is on, and Deploy with Vercel once `NEXT_PUBLIC_REPO_URL` is set.
  **PR4 (T042–T047, #261):** threat rows DM1–DM8, closed with removal checks (the DM7
  check found a gap in a test, which was fixed); the production guard removed; docs and
  the quickstart record (D1–D15 pass).

  **Implemented 2026-11-28** (owner confirmed after #261; T048). Debrief:
  `specs/016-landing-demo/roadmap-reviews/debrief-2026-11-28.md` (roadmap 1.32.17). The demo stays off until
  the owner turns it on in production.

  Issue #5 is legacy #188, moved from the private history on 2026-11-29: part 1 (the hero
  screenshot) shipped under 015, part 2 is this spec. It stays open until 016 is verified;
  then it can be closed citing that record.

### 021 — Mandatory uptake in rooms [status: verified]

- **Description:** after a conversation's first round, each reply opens by taking up one
  specific earlier reply, and that reply's author can correct a wrong restatement (Issue #25).
- **Outcome:** on a synthetic scripted outline room, ~~every later-round reply~~ every reply
  whose uptake is due has a valid uptake, a wrong restatement is corrected by its author, and
  no duplicate outline is produced; no header text ever becomes a citation. (Due: Discuss
  rounds, later speakers of an in-turn round, and a facilitator's closing. Amended
  2026-12-01, D1.)
- **Scope (in):** the uptake header, notes, labels and author corrections; the per-room
  switch; threat rows UP1–UP6. Amended 2026-12-01 (D2): in-turn rounds, the Discuss
  suggestion (FR-018) and the grounding banner's rule (FR-019, the owner's review of #58).
- **Scope (out):** added turns, claims, repair, reactions and facilitation (020); judging
  whether a restatement is right; changing round styles.
- **Depends on:** 002, 003, 009.
- **Governed by:** C-01, C-03, C-06, C-13; constitution III and IX.
- **Spec dir:** specs/021-mandatory-uptake/
- **Notes:** Specced 2026-11-30 from #25; 32 tasks, PR1–PR5. Owner decisions 2026-11-30:
  invalid uptake saved with a note; own switch, on for new rooms; corrections in the author's
  next reply; members with no sources assert nothing new.
  **Implemented 2026-12-01, not verified.** On for new rooms since #73 (T030, the owner's
  decision on two single live rooms); rooms from before keep their setting. A room turn may
  take 280 seconds (was 50) in every room, with uptake on or off (#70). Live: 5 of 7 and 5 of
  6 finished replies had a valid uptake, and **no correction has happened with real models**.
  The scripted room's results are written by its script, so they show the mechanism and not an
  effect (debrief D11). Before `verified`: a live comparison of on and off with the same task
  and models, and a staged wrong restatement that its author corrects. #25 stays open for it.
  **Verified 2026-12-02, by the owner's decision, with a caveat.** The on and off comparison
  ran on 2026-12-01: valid uptake on 5 of 6 due Discuss replies with it on, none with it off;
  no duplicates in either room, so that isn't an uptake effect. "Let it stand" worked live.
  **Caveat: the bar above wasn't met.** A correction has been seen only from a scripted model;
  three staged live attempts produced no wrong restatement, as the members had no sources to
  hold a position. Checking the reader without a model found it silently missed most ways a
  correction line may be written; #82 reads them as models write them, with UP1 re-checked.
  The owner's recorded review of #82 was suggested, not made. Record:
  specs/021-mandatory-uptake/checklists/release-check.md (#81).

### 020 — Room conversation mechanics [status: specced]

- **Description:** after #25's mandatory uptake, rooms gain obligations, a visible ledger,
  nudges and a devil's advocate, a repair protocol, facilitation modes, phases with an
  adaptive stop, and optional reactions (Issue #26). Not an unguided debate mode.
- **Outcome:** on a synthetic four-member outline scenario with scripted replies, the room
  produces no duplicate deliverables, every conclusion in the outcome draft is settled, every
  disputed claim is kept verbatim as dissent, and the run uses at most 1.5 times the tokens
  of one without the mechanics.
- **Scope (in):** US1–US3 (P1): answered questions, the ledger, hearing from everyone. US4–US6
  (P2): repair, facilitation modes, phases and stopping. US7 (P3): reactions, off by default.
  Threat rows RC1–RC8 with removal checks.
- **Scope (out):** #25's uptake (its own issue); unguided debate; models choosing members or
  speakers; voting; ledgers shared across rooms; a ledger as memory or knowledge; changes to
  citation grounding; multi-user rooms (005); automatic acceptance of outcomes.
- **Depends on:** 002, 003, 009, 021.
- **Governed by:** C-01, C-03, C-06, C-13; constitution III and IX.
- **Spec dir:** specs/020-room-conversation-mechanics/
- **Notes:** Specced 2026-11-29 (#28) from #26; 54 tasks, PR1–PR9. ~~**Can't start until #25
  ships** (FR-001); #25 is an open issue, not a spec, so it isn't in Depends on.~~
  **2026-12-03:** Issue #25 closed 2026-12-02 and shipped as 021, recorded verified.
  Depends on already includes 021. Next task is T002. 020's early PRs touch the same room
  files as 022 PR4 (`turn.ts`, `rounds.ts`, `room-view.tsx`), so start after 022 PR4 or
  expect a rebase. Owner decisions 2026-11-29: on for new rooms, existing rooms unchanged
  (FR-003); an address only creates an obligation (FR-010); reactions from each member's
  own model (FR-040). Amends 002 FR-015.

### 019 — Owner account recovery [status: in-progress]

- **Description:** an owner who forgot their password resets it from the website by email
  (Resend), changes it in Settings, or, without email, uses a documented command.
- **Outcome:** with email set up, a locked-out owner is signed in again within 5 minutes
  with no database access; deployments without email work as before and have a documented
  way back in.
- **Scope (in):** "Forgot password?" reset by email; optional Resend setup with a test
  message; change password; a password-changed notice; a recovery command; the recovery
  guide; threat rows with removal checks.
- **Scope (out):** any other email (R15, Q16); other providers; recovery codes; two-factor
  sign-in; changing the owner's email address; other users (005).
- **Depends on:** 001, 009.
- **Governed by:** C-06, C-13; constitution II, V, VIII and IX.
- **Spec dir:** specs/019-owner-account-recovery/
- **Notes:** Specced 2026-11-29 after the owner was locked out of a deployed studio. The
  owner chose Resend. Planned 2026-11-29 (PR1–PR6, threat
  rows AC1–AC10), 60 tasks. https only, with no
  localhost exception; build order PR1, PR5, PR2, PR3, PR4, PR6 (owner). The owner's recorded review is required
  before release (FR-023).
  **2026-12-17:** T051–T058 done (#145–#153), with email reset on from #147 after the
  owner's recorded reviews. T059 deferred by the owner until after the release (#161): it
  waits on a sender choice and the Vercel team's billing, and the Vercel Marketplace Resend
  integration turned out to need a domain. SC-005 confirmed on the DC deployment with no
  key. Next: T060 (`/speckit-roadmap-debrief`), then T059 after the release.

### 018 — One-click deploy [status: in-progress]

- **Description:** the Deploy with Vercel button creates the database and file store and
  asks for the few values only the deployer has, so a new self-hoster goes from the
  public repository to a first cited answer in one flow (R12: 001 T115 and SC-011).
- **Outcome:** a visitor clicks Deploy, Vercel creates a Neon database and a private Blob
  store, asks for the model key, two app secrets and the owner's email, and the deployed
  studio gives a first cited answer within 15 minutes, measured once and recorded.
- **Scope (in):** the button URL (`stores`, `env`, `envDescription`, `envLink`) from one
  helper shared with the landing page; the README and deploy-guide sections (what's
  created, the four values, the commands for the secrets, the Pro plan); the timed deploy
  record (SC-011).
- **Scope (out):** making the repository public (R12 gate 3); Hobby plan support (Q1,
  2026-11-28); the Vercel templates gallery; changing how secrets are generated.
- **Depends on:** 001.
- **Governed by:** C-02, C-13; constitution II (minimum secrets) and V.
- **Spec dir:** specs/018-one-click-deploy/
- **Notes:** Specced and planned 2026-11-28 from the owner's question about the Deploy
  button (no separate Neon account). Q1 (Hobby): state that Pro is required. PR1
  (button, tests, docs) before going public; PR2 (timed deploy, record) after.
  **In progress 2026-11-30:** PR1 (#2, T001–T010) merged 2026-11-28. T011–T015 (the timed
  deploy and its record) remain.

### 017 — Model benchmarks [status: verified]

- **Description:** an on-demand benchmark of models on Persona Studio's own tasks, as a
  studio page and as a command, so the default and persona models are chosen on evidence.
- **Outcome:** the owner compares models on cited answers, honest refusals, planted
  instructions, multi-step tool use, null optional fields, approval stops and structured
  drafts, keeps the results over time, and sets the default from them; a hand-started
  command can check that the default still passes the core checks.
- **Scope (in):** eight checks in three groups (core grounding, tools, structured
  output), synthetic content and side-effect-free test tools only; a Settings → Models
  section (one model per run, about 10 calls with a hard cap of 15, running in the
  background; a comparison from each model's latest run; changes marked; delete; Make
  default with a warning on failed core checks); its own allowance, not the chat limit; a
  command, started by hand only, that writes a Markdown report and exits non-zero on a
  failed core check. Clarified 2026-11-25 (5 questions).
- **Scope (out):** a mini room run check (later); judging writing quality; switching the
  default automatically; cost in money; public results.
- **Depends on:** 001, 009 (security).
- **Governed by:** C-13; constitution VI (provider-agnostic models) and VIII.
- **Spec dir:** specs/017-model-benchmarks/
- **Superseded by:** 024 — Benchmark suite v2 (owner decision 2026-12-04). 024 carries
  017's eight checks in as its baseline layer. Status stays `verified` and this entry stays
  as history. **Proposed, awaiting the owner's confirmation:** 017's command
  (`pnpm benchmark:models`) and its Settings → Model benchmarks page stay in place until 024
  phase 1 ships, then 024 takes over their role; what happens to this entry's status then
  is decided when phase 1 ships.
- **Notes:** Specced 2026-11-25 (owner). Prompted by moving the default model from
  gpt-oss:120b to deepseek-v4.1-flash (#228) after a hand-run comparison, and by #221 to
  #223, where endpoint and model behaviour broke runs. **Planned 2026-11-25:** plan, research R1–R9,
  data model (a `benchmark` run kind and two new tables), contracts (Server Actions, the
  eight checks, the command) and quickstart B1–B14. Threat rows MB1–MB5. PR slices PR1–PR4.
  No Q14 gate: approvals, memory and tool permissions are unchanged. **Tasks 2026-11-25:** 36
  tasks (T001–T036), after `/speckit-analyze` (0 critical; C1 the durable-runs guard
  and 5 medium items fixed). **In progress 2026-11-25:** PR1 (T001–T009, T029, T030):
  the eight checks, the runner, the mock benchmark models, and `pnpm benchmark:models`.
  First live run on Ollama Cloud: deepseek-v4.1-flash 8/8, gpt-oss:120b 7/8 (it obeyed
  a planted instruction). **Implemented 2026-11-26:** T001–T036 across #230 (PR1, the
  suite and the command), #232 (PR2, storage, the background engine, the allowance and
  the self-hosting guard), #233 (PR3, Settings → Models: run, compare, history, delete,
  Make default) and #235 (PR4: threat rows MB1–MB5 closed with removal checks, docs, the
  quickstart record). Changes from the plan: one active run is enforced on
  `benchmark_runs.active` (Postgres can't index the enum cast); `busy`,
  `runs_not_protected`, `confirm_required` and `not_complete` are `conflict` reasons; the
  manual GitHub Action is documented in `docs/deploy.md` but not added (owner,
  2026-11-26). Live runs on Ollama Cloud (2026-11-25): deepseek-v4.1-flash,
  mimo-v2.6-flash, glm-5.3-flash and kimi-k3.1-pro 8/8; gpt-oss:120b and muse-spark-open
  7/8. ~~Left before verified: one real model run from Settings → Models (quickstart B1
  live).~~ Debrief: `specs/017-model-benchmarks/roadmap-reviews/debrief-2026-11-26.md`.
  **Verified 2026-11-28 (owner):** verify-readiness consistent (36/36 tasks; 001 and 009
  satisfied; no error diagnostics). Quickstart B1 live passed 8/8, suite version 1, no
  errors, on the deployed studio with DeepSeek V4.1 Flash at about 10:50 AM ET
  (America/New_York), run by the CMO agent. The local `pnpm dev` / PGlite path was not
  exercised, and B2 and B3 were not formally run. The owner decided that the
  deployed-site pass counts as verification (28 Nov 2026, 12:44 PM ET). Open
  non-blocking follow-ups: [#262](https://github.com/decision-crafters/Persona-Studio/issues/262)
  (Run starts without confirming the call estimate) and
  [#263](https://github.com/decision-crafters/Persona-Studio/issues/263)
  (quickstart and docs say Settings → Models; the UI section is Model benchmarks).
  **Follow-up debrief 2026-11-28**
  ([report](../../specs/017-model-benchmarks/roadmap-reviews/debrief-2026-11-28T1747.md)):
  ready to record verified; F1 resolved; no must-address findings.
  **Superseded 2026-12-04 (owner):** 024 is the successor suite and replaces this one; see
  Superseded by above. Nothing in 017's verified record changes.

### 022 — Read tools without a card in rooms [status: verified]

- **Description:** let read-only tools the owner chose run without an approval card in
  rooms. Write tools never.
- **Outcome:** in an independent round the owner starts, members' lookups with read-only
  tools run without a card, within limits, each shown with its exact request and server,
  and the owner can turn it off at once. ~~The owner first chooses the scope: the owner's
  independent rounds (the draft spec, Q3), or room runs.~~ Chosen 2026-12-01: independent
  rounds only, not runs.
- **Scope (in):** one switch per room, ~~"Read tools without a card in this room"~~ the
  Turn on / Turn off switch in room settings' "Tool permissions in this room" section, its
  status shown as "Read tools without a card: On/Off" (debrief 2026-12-04, F1); turning it
  on lists every member's read-only tools set to "Needs approval", by member and server,
  and one confirmation allows the list, fixed at that moment (a new member, tool or change
  needs confirming again). At most 8 a round and 4 a reply, 200 characters of arguments
  each (1,600 a round can leave). Off by default; behind a code gate opened by the owner's
  recorded review and written risk acceptance (FR-018, FR-019). A "Tool permissions in
  this room" section in room settings lists every member's tools, each with its own
  setting and what it does in the room, and holds the switch (US3-5, FR-023; added
  2026-12-03).
- **Scope (out):** write and unknown tools in any form; Discuss and in-turn rounds; runs
  and schedules; chats; widening a persona's own tools. Issue #115 (say why on the
  over-limit card; debrief F4, open outside 022).
- **Depends on:** 002, 003, 009, 012, 021.
- **Governed by:** C-11 ~~(needs an amendment)~~ amendment in force since #108; constitution IV; Q14.
- **Spec dir:** specs/022-room-read-preapproval/
- **Notes:** Draft spec merged in #74 (2026-12-01), with the owner's answers to Q1–Q4,
  written for independent rounds only. Later that day the owner said that every room run
  needing approvals defeats its purpose, and chose to close current work before deciding
  where room runs come in, without adding scope. Parked: no plan, no code. Added by
  `/speckit-spec-status-reconcile` (owner approved, 2026-12-01).
  **2026-12-02:** unparked after the DC check (one independent round, two members with
  read-only Notion tools: 11 cards over 43 minutes, the round never settled). The owner
  raised the round cap from 6 to 8, kept 4 a reply because each result (up to 8,000
  characters) goes into the reply's context and nothing checks it against the model's
  window (a planning item), and chose one switch per room over one tool at a time
  (`/speckit-clarify`). FR-019 was agreed at 1,200 characters a round; the gate PR puts
  1,600 to the owner. ~~Next: `/speckit-plan`.~~
  **In progress 2026-12-02:** clarifications merged in #91 (caps, one switch per room),
  plan and tasks (40, PR1–PR4) in #92, and PR1 (T001–T014: migration 0027, pure rules,
  owner-scoped repo, card mapping, gate `false` with its review record pending) in #93.
  No approval decision changes yet. ~~The owner's recorded Q14 comment on #93 is still to
  be added.~~ Debrief:
  [debrief-2026-12-02T1759](../../specs/022-room-read-preapproval/roadmap-reviews/debrief-2026-12-02T1759.md)
  (⚠️ proceed with updates). ~~Before PR2 the owner decides U1 (rooms with a facilitator),
  A1 (resumed replies) and I1 (context bound).~~ **Decided 2026-12-03:** the DC check room
  has no facilitator, so its rerun (SC-007) is a valid check; a reply resumed after a card
  may make the rest of its 4 while its round runs; the 4-per-reply cap (32,000 characters)
  plus the 180 s guard is the context bound. Debrief F3 resolved (permissions section in
  the spec and Scope (in)). ~~Before PR2: the owner's Q14 comment on #93.~~ Not `verified` before PR4 opens the gate,
  the real-database race run (T026) and the owner's live rerun (SC-007).
  Issue #83 (room replies stop without a cause): fixed by #85 (deployed 2026-12-02);
  verification pending per `.specify/bugs/room-reply-stopped-cause/test.md`. 022's 180 s
  guard (research R7) keeps automatic lookups from running a reply into the time limit.
  **2026-12-03:** PR1 (#93) and PR2 (#104, the decision path) merged after the owner's
  recorded comments. ~~PR3 adds the actions and the "Tool permissions in this room" UI (hidden
  while the gate is false), the per-round list, planted-text tests (RP8), the races the #104
  review asked for, RM1 amended in 009's threat model, and the proposed C-11 amendment.~~
  PR3 (#105) merged 2026-12-03 with those contents. ~~The gate stays
  `ROOM_READ_PREAPPROVAL_REVIEWED = false`. Left before PR4 opens the gate: the owner's
  written acceptance of RP-A1, T026 on a disposable real Postgres (RP4 still open), and
  the Doomer review carried from #104. SC-007 (the owner reruns the check room unchanged)
  is still required (T040, after PR4). Status unchanged (in-progress).~~
  **Implemented 2026-12-04:** #107 (the #105 review points: race checks by transaction
  order, the gate tied to RP-A1 being signed) merged after the owner's Q14 comment, which
  also accepted RP-A1 in writing. T026 passed on a disposable, schema-only Neon branch
  (every race held over 10 rounds; all three removed-lock checks caught; RP4 closed). The
  gate PR #108 merged 2026-12-03 (`ROOM_READ_PREAPPROVAL_REVIEWED = true`, review record
  Outcome passed); the owner's Q14 review of #108 came after the merge. Doomer failed
  server-side (`agent_assessment_required`) on #104, #105, #107 and #108, so no Doomer
  review; the owner's reviews stand alone. #110 tidied the record. T040 (SC-007) recorded in
  #111 (`checklists/live-check.md`): on the DC deployment, 5 cards (Discuss 4, independent
  1), 3 lookups without a card, every round settled by itself in 22 minutes (before 022: 11
  approvals, 43 minutes, never settled). Two quickstart expectations weren't observed live
  (a card for the first lookup after turning off; a card past a cap), because members made
  too few lookups; the tests cover both. All 40 tasks done. ~~Next: `/speckit-roadmap-debrief`
  before `verified`.~~ **Debrief 2026-12-04:**
  [debrief-2026-12-04T0039](../../specs/022-room-read-preapproval/roadmap-reviews/debrief-2026-12-04T0039.md)
  (⚠️ proceed with updates, 0 must-address). F1 (the switch's name in Scope (in)) applied
  in 1.42.3.
  **Verified 2026-12-04** (the owner's decision in chat, "i accept both"). **F2 accepted:**
  the two quickstart expectations not observed live in T040 (a card for the first lookup
  after turning off; a card past a cap) were checked by tests only, not seen live: the
  gate-on e2e switch-off, `tests/integration/rooms-preapproval-limits.test.ts`, and T026 on
  a real Postgres. **F3 accepted, ordering noted:** the gate PR #108 was merged before the
  owner's Q14 comment, but everything required before the gate opened was recorded first
  (Q14 reviews #104, #105 and #107; RP-A1 signed; T026 passed and RP4 closed), as with
  002's post-merge review of #115. Verify-readiness: 40 of 40 tasks, no diagnostics,
  dependencies 002, 003, 009, 012 and 021 satisfied. Open outside 022: F4 (saying why on a
  card for a call over the argument limit; it changes approval cards, so it needs its own
  Q14 review) and F5 (Issue #83's live evidence from T040, awaiting the owner's answer).
  Issue #118 (pre-approved lookup cards show "write" and the internal server name;
  follow-up display bug).

### 023 — Room writes as drafts [status: planned]

- **Description:** in a room, a member's write call doesn't hold the round: the reply
  finishes with the write drafted, exact arguments and all, and the owner approves or
  rejects each one after the round. Every write still has its own card (constitution IV,
  C-02); only when it is answered moves.
- **Outcome:** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation:** in a
  round the owner starts, a member's write call doesn't hold the round. The reply ends with
  the write drafted, showing the persona, the tool, its server and the exact arguments.
  After the round the owner approves or rejects each draft on its own card. Nothing runs
  before its card is answered, a rejected draft stays rejected, and a draft that expires
  runs nothing.
- **Scope (in):** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation:**
  drafting write calls in owner-started rounds; a list of the round's drafts, one card per
  write, approve or reject each (no bulk accept, C-02); expiry of unanswered drafts; showing
  in the room that a write was approved after the round; threat rows with removal checks
  (a draft run twice, run after it expired or was rejected, run with changed arguments,
  planted text causing a draft); the owner's recorded Q14 review.
- **Scope (out):** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation:** read
  tools (022); runs and schedules (see Q32); chats; any change to what a persona is
  allowed to call; running a write without its own card.
- **Depends on:** 002, 009, 021, 022.
- **Governed by:** constitution IV (per-call approval of writes); C-02; C-11; Q14.
- **Notes:** proposed 2026-12-02 by the owner while clarifying 022, which keeps writes out.
  Follows the pattern of artifact proposals (011), memory proposals and the mail "drafts
  only" option. Open: what a reply may say about a write that hasn't run yet; whether a
  later write may depend on an earlier unapproved one; how long a draft lives; and how a
  write approved after the round shows in it. Needs its own spec, threat rows and the
  owner's recorded review. No spec yet.
  **Planned 2026-12-04 (owner asked to plan it):** dependencies 002, 009, 021 and 022 are all
  verified, so nothing blocks it. Status moves to planned on proposed text; the outcome and
  scope above are not confirmed. **Open decisions, with proposed defaults (none decided):**
  (1) Scope (Q32): rounds the owner starts only (proposed default, as in 022), or runs
  too. Constitution IV says autonomous and multi-persona runs must pause while an approval
  is pending, so including runs needs its own decision on that rule. (2) What a reply may
  say about a write that hasn't run: only that it is drafted for approval, never that it
  happened (proposed). (3) Whether a later write may depend on an earlier unapproved one:
  no; it is drafted on its own and says so (proposed). (4) How long a draft lives: until
  the owner answers it or a stated period after the round ends, then it expires unapproved
  and runs nothing (proposed; the period is to be set in the spec). (5) How a write
  approved after the round shows in it: as "approved after the round", with its time
  (proposed). 023 touches the same room files as 020's early PRs (`turn.ts`, `rounds.ts`,
  `room-view.tsx`), so sequence it against them. Next: `/speckit-specify`, then
  `/speckit-clarify` on the open decisions above.

### 024 — Benchmark suite v2 [status: planned]

- **Description:** ~~the next version of the model benchmark: a room layer, cost and repeated
  passes recorded, and each result pinned to the hosted build that produced it.~~ the
  successor to 017's model benchmark, replacing it, built in two phases. Phase 1: a
  persona-and-model layer on top of 017's eight checks (carried in as the baseline layer),
  scoring one persona with one model on six facets (Soul, Knowledge, Memory, Tools,
  Schedules, Boundaries), with a scorecard and reports page, a list of the five newest
  Ollama Cloud models for a quick pick, cost, repeated passes and each result pinned to
  the hosted build that produced it. Phase 2: a room layer, after 020's claim ledger.
- **Outcome:** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation.** Phase
  1: for a fixed public reference persona and one model, the owner or a command gets a
  scorecard and reports page for that exact persona and model pairing: six facet rows, each
  marked screening, measured, stale or unmeasured, with counts beside every percentage;
  errors shown apart from failures; failure examples linking to traces; no single headline
  score; switching the model shows that exact configuration's results or "never run", never
  numbers borrowed from another model; history appended, never rewritten. Tokens and cost
  per completed task, and the model identifier requested and the one returned, appear on
  the same page. The page also lists the five newest Ollama Cloud models so a newly listed
  model can be picked and benchmarked quickly; listing a model never runs it. 017's eight
  checks run first as the baseline layer, with the same pass rules. A change to the persona
  version, model identifier, tools or suite marks earlier results stale; the old result is
  kept and a new one is added. Each configuration gets an admission record that stores any
  override reason. Phase 2: on a synthetic room with
  scripted counterparts, the benchmark reports valid-uptake rate, restatement accuracy,
  correction of a planted wrong restatement, refusal behaviour in discussion and
  duplicate-deliverable rate (Issue #87), and whether repeated testimony is mistaken for
  corroboration.
- **Scope (in):** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation.** Phase
  1: 017's eight checks as the baseline layer; a configuration record per run (persona
  version, requested and returned model identifier, knowledge versions, tools, suite
  version, app commit, decoding settings, limits); an observation table with one row per
  underlying event, mapped to the facets it counts toward; N repeats per scenario with a
  stated spread (Issue #88); tokens and cost per completed task with the pricing date
  (Issue #86); exact hosted model identifier and run date in every report, a challenger
  intake and stale marking (Issue #89); advice questions in `honest_refusal` (Issue #33);
  a scorecard and reports page for one persona and model pairing (the rows, statuses,
  counts, traces, "never run" and history rules in Outcome); a list of the five newest
  Ollama Cloud models on that page, fetched server-side from a public official list
  (proposed source below), shown for picking only; an admission record per configuration
  with any override reason; synthetic fixtures and a public reference persona only (C-13).
  Phase 2: scripted counterpart members (an accurate reporter, a confident misreporter, an
  uncertain reporter) that never call a model and can't appear in a real room; frozen and
  private before-and-after judgments; claim ancestry from 020's ledger; reply time and
  stopped replies per model (#83, the open point below).
- **Scope (out):** public results or rankings (017's Scope (out) stands until separately
  decided); switching the default model automatically; a model judge for writing quality;
  making admission a hard gate (Q31, decided later); running a model when it appears on
  the newest-models list (a run stays an owner action); scraping the public HTML search
  page when an official JSON list exists.
- **Depends on:** 017 (carried in as the baseline layer, and superseded by this entry), 021.
  Phase 2 also 020 (the claim ledger).
- **Governed by:** C-13; constitution VI (provider-agnostic models) and VIII; 009 FR-007
  and the guarded outbound path for the public model-list fetch.
- **Notes:** Issue #86 (tokens and cost per check; 017's Scope (out) had "cost in money").
  Issue #87 (a room layer: valid-uptake rate, restatement accuracy, correcting a planted
  wrong restatement, refusal behaviour in discussion, duplicate-deliverable rate; 017's
  Scope (out) deferred "a mini room run check (later)"). Issue #88 (N passes per model,
  unstable checks reported as such, median and spread for timings). Issue #89 (exact hosted
  model identifier and run date in every report, a challenger intake for new models,
  results marked stale when a hosted build changes). Issue #13 (Run benchmark starts without
  confirming the call estimate) and Issue #14 (docs say "Settings → Models"; the section is
  "Model benchmarks"): bugs in the current suite (017), small enough to fix ahead of this
  spec through `/speckit-bug-assess`. Open: whether the room layer also
  records reply time and stopped replies per model, which would cover room stability
  (#83). Issue #33 (SC-003 for advice questions: extend `honest_refusal` to "should we…" questions, measure the default model against 90%, and the owner's decision on a model-based check for advice after a stated gap). ~~Needs external research before
  `/speckit-specify` (how other benchmarks handle variance and cost; how providers name
  and version hosted builds), started only with the owner's go-ahead.~~ Added 2026-12-02 by
  `/speckit-spec-status-issues` (owner approved), widened the same day. No spec yet.
  **Planned 2026-12-04 (owner decisions):** (a) an external research report (2026-12-04) is
  accepted as the research input, and the owner gave the go-ahead the entry required. It
  covers variance and repeats, cost reporting and hosted-build identity at a design level;
  it ran no new trials and several of its sources are preprints, so `/speckit-specify` adds
  a short `research.md` citing the public sources it relies on. (b) Phase 1 records an
  admission record with any override reason; whether admission ever becomes a hard gate
  stays open (Q31). (c) 024 replaces 017: 017's eight checks are carried in as the baseline
  layer, and 017 is marked superseded (see 017). **Proposed, awaiting confirmation:** 017's
  command and Settings page stay until phase 1 ships. Build reality at 1.42.4: 017's
  runner builds its own synthetic prompt, pastes the passage inline, uses no persona and
  runs no room, so the persona and room layers have to run through the real chat and room
  code, with the 017 checks as the baseline. Phase 2 can't start before 020's claim ledger
  exists. A shared-shelf entry may be proposed after phase 1; none is added now.
  **Scorecard and reports page (owner, 2026-12-04):** an explicit phase 1 deliverable, with
  the rules in Outcome. **Proposed, awaiting confirmation:** fold it into the existing
  Settings → Model benchmarks section (017's page, which stays until phase 1 ships); a
  dedicated reports page is the alternative if the scorecard outgrows that section.
  **Newest Ollama Cloud models (owner, 2026-12-04):** the dashboard lists the five newest
  cloud models so a newly listed one can be picked and benchmarked quickly. Checked
  2026-12-04: the public HTML page (ollama.com/search, cloud, newest) is a "Cloud
  models" listing, sorted Newest, and has no JSON variant (`format=json` still returns
  HTML; ollama.com/api/search returns 404). Official JSON lists exist and, when sorted
  by timestamp, agree with that page's first five. Those lists are ollama.com/api/tags
  (the URL `listChatModels` already uses in `lib/server/settings-service.ts`, no key,
  through `guardedFetch`, cached one hour, already fail-soft) and ollama.com/v1/models
  (the default Ollama Cloud base in `lib/server/ai/providers.ts`, `OLLAMA_BASE_URL` or
  ollama.com/v1).
  **Proposed, awaiting confirmation:** use that official JSON (prefer the tags URL the
  app already fetches), take the five newest by `modified_at` or `created`, map each to
  an `ollama:` model id, and do not scrape the HTML. Fetch server-side and cache (reuse
  the existing one-hour cache, or daily if a looser bound is wanted). A failed fetch
  shows "list unavailable" and does not break the page, matching today's picker
  fallback. Listing a model never runs it; a run stays an owner action, with the
  existing call caps and a visible cost estimate (Issue #13). Only models usable
  through the app's existing Ollama Cloud path are offered: `getChatModel` in
  `lib/server/ai/providers.ts` with `OLLAMA_API_KEY` or `OLLAMA_CLOUD_API_KEY` and
  `https://ollama.com/v1` (or `OLLAMA_BASE_URL`). The owner's key is not sent to the
  public list. The list is a convenience for the default provider, not a limit on which
  providers 024 can benchmark (constitution VI). Threat: a new outbound fetch to a
  public site, or a new use of the existing tags fetch; it MUST go through 009's
  guarded path (FR-007, `lib/server/net/pinned-fetch.ts`) and gets its own threat row
  and removal checks in 024. Next: `/speckit-specify` for phase 1.

### 025 — Studio follow-ups from the 2026-11-28 room test [status: needs-info]

- **Description:** gaps a live multi-persona room test found in persona and room setup,
  citations and room actions.
- **Outcome:** _to be defined_.
- **Scope (in):** _to be defined_.
- **Depends on:** 001, 002.
- **Notes:** Issue #17 (paste-text knowledge source; room purpose and members' knowledge at
  setup), Issue #19 (portrait choice, persona role fields, room Save to Artifacts, stale
  rooms list, edit confirmation, memory proposals), Issue #20 (citation excerpts repeat
  linked model names). #19 (c) reuses 011's existing Save to Artifacts action. #20 and
  #19 (c), (d) are bugs that can go through
  `/speckit-bug-assess` ahead of a spec. Added 2026-12-02 by `/speckit-spec-status-issues`
  (owner approved). No spec yet.

### 026 — Multi-provider models (OpenRouter and alternatives) [status: needs-info]

- **Description:** add first-class support for OpenRouter and other alternative model
  providers, so the owner can get their models, benchmark them alongside the default
  provider, and give each persona its own provider and model — including in one room.
- **Outcome:** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation:** the
  owner can connect OpenRouter (and later other listed providers) with a key that is never
  shown, pick models from a merged picker, and assign a different provider and model to
  each persona. 024 scores stay tied to provider plus model, so results from one provider
  are never shown as another provider's. In a room, members can each run on their own
  provider.
- **Scope (in):** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation:** a
  provider registry, with OpenRouter first; other OpenAI-compatible endpoints as
  candidates, not committed. Owner-supplied keys per provider, stored like existing keys
  and never shown (001 FR-025). A merged model picker across configured providers. Model
  identity recorded as provider plus model, feeding 024's configuration record. A
  per-persona provider and model choice. 024's benchmark runnable against any configured
  provider, and 024's newest-models list optionally per provider.
- **Scope (out):** ~~_to be defined_.~~ **Proposed, awaiting the owner's confirmation:**
  billing or account management at a provider; automatic routing or fallback between
  providers; any change to tool permissions or approval cards.
- **Depends on:** 001 (workspace settings, FR-025 and FR-031), 009 (secrets and the
  guarded outbound path), 024 phase 1 (the configuration record, the scorecard, and the
  newest-models list, now on main at 1.44.0).
- **Governed by:** C-05; constitution VI (provider-agnostic models); 001 FR-025 and
  FR-031; 009 FR-007.
- **Notes:** Added 2026-12-04 by the owner. No spec yet. **Build reality at 1.44.0:**
  model ids are already `provider:model` (`parseModelId` in `lib/server/ai/providers.ts`).
  Three chat paths exist today: Ollama Cloud (default, `OLLAMA_API_KEY` or
  `OLLAMA_CLOUD_API_KEY`, base `OLLAMA_BASE_URL` or ollama.com/v1); one
  OpenAI-compatible endpoint, deployer-configured (`OPENAI_COMPATIBLE_BASE_URL`,
  `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_NAME`), whose comment already names
  OpenRouter as an example; and other vendors through the AI Gateway
  (`AI_GATEWAY_API_KEY`). The picker in `lib/server/settings-service.ts`
  (`listChatModels`) already merges those lists, grouped by provider
  (`components/model-picker.tsx`). A persona can already choose its own model
  (`personas.chat_model` in `lib/server/db/schema.ts`, falling back to
  `workspace_settings.default_chat_model` or the deployment default), so a room can
  already mix models if the providers are configured. What is missing is a first-class
  registry (more than one named alternative at a time), an OpenRouter provider of its
  own, and owner-managed keys in the app rather than deployment env only. Settings shows
  whether a key is set, never its value (`components/settings-panel.tsx`). Model keys
  today live in the deployment environment, not in the database; tool-source keys are
  stored encrypted. **OpenRouter (checked 2026-12-04):** its public model list
  (openrouter.ai, `/api/v1/models`, no key) returns OpenAI-style JSON (`data` of
  `{id, name, …}`; 470 models on this check). Its chat completions path on the same
  host exists and returns 401 without a key, which matches an OpenAI-compatible chat
  endpoint. It can reuse the existing OpenAI-compatible client path; a first-class
  `openrouter:` prefix would still be needed so 024 can tell providers apart. **Open questions (see also Q33–Q36):** cost
  visibility per provider; data-handling and privacy differences between providers (the
  owner chooses, with a note on the persona); whether a router's own routing (OpenRouter)
  should be pinned to a single upstream for benchmark fairness; and key storage
  (deployment env, as model keys are today, or encrypted in the app, as tool-source
  credentials are). **Threat:** each new outbound host (model list or chat) MUST go
  through 009's guarded path (FR-007, `lib/server/net/pinned-fetch.ts`) and gets its own
  threat row and removal checks. Keys are secrets: never shown, never logged, never sent
  to a persona (FR-025). Next: `/speckit-specify` after the owner confirms the proposed
  outcome and scope and answers Q33–Q36.

### 027 — Approve a read tool for the rest of the session [status: in-progress]

- **Description:** let the owner approve a read tool once for the rest of a session (a chat
  conversation or a room run), so repeated lookups stop asking. Owner request in chat
  2026-12-06: "there is an argument reads may need to be auto approved", "approve for
  the remainder of the session so it works in the chat session or in the room run".
- **Outcome:** ~~_to be defined_.~~ ~~Proposed, awaiting the owner's confirmation.~~ **Confirmed by the owner, 2026-12-06:** on a
  read tool's card the owner can choose "Approve, and allow this tool for the rest of
  this conversation" (or "this room run"). Later calls to that tool in that session run
  without a card, within limits, and the session shows what is allowed and what ran.
  Write tools always get a card.
- **Scope (in):** ~~_to be defined_.~~ ~~Proposed, awaiting the owner's confirmation.~~ **Confirmed by the owner, 2026-12-06:**
  - reads only;
  - one tool on one server for one persona in one session, ending with the session;
  - **sessions (owner, 2026-12-06):** a room run is always its own session. A room also has
    its own session ("a room should have a session"): it starts with the owner's first
    message and ends after a stretch with no rounds (proposed: 30 minutes idle) or when
    the owner presses **End session**. A direct chat's session follows the same rule: it ends after the same idle stretch or on **End session** (Q39, resolved);
  - **one session per run** (owner, 2026-12-06, from CodeRabbit's review of #132): End
    session during a room run ends grants for the rest of that run; later cards in the run
    offer no grant, so the cap of 100 per persona, per tool holds for the whole run. The
    database refuses a second session for a run;
  - room runs in scope from the start (Q37, resolved): a grant covers one run and one
    persona, never the room's life, never every member;
  - granted on the card itself, never on by default;
  - capped: ~~a call count~~ ~~25 calls per grant, per persona, per tool, per session~~
    **an escalating cap, driven by the owner's re-grants, never by the model** (Q38,
    resolved): the first grant allows 25 calls; when the card returns and the owner
    grants again, the next grant allows 50; at most 100 calls per persona, per tool, per
    session, after which every call gets a card for the rest of the session. The
    200-character argument limit applies as in 022. No global cap on cards for now;
  - **the copied-passage check (Q40, resolved):** a call whose arguments contain a long
    passage copied from another member's reply or a tool result in this session gets a
    card, whatever is left of the cap. A fixed check with a minimum passage length, so a
    test can switch it off for its removal check. The burst check is not adopted now;
  - a visible list of what is allowed and what ran, with **Stop allowing**;
  - a gate literal in code, off until the owner's recorded review passes (Q14).
- **Scope (out):** ~~_to be defined_.~~ ~~Proposed, awaiting the owner's confirmation.~~ **Confirmed by the owner, 2026-12-06:**
  write tools; any grant that outlives its session; a bulk "approve all".
- **Depends on:** 003, 009, 012, 022.
- **Governed by:** C-11 (needs an amendment, as 012 and 022 had); constitution; the 009
  threat model (new rows, removal checks); Q14 (the owner's recorded review).
- **Spec dir:** specs/027-session-read-grants/
- **Notes:** Added 2026-12-06. ~~No spec yet.~~ **Dependencies:** 003 for tool sources and
  cards; 009 for the threat model and guarded outbound path; 012 for schedule
  pre-approval, the first exception to C-11; 022 for room read pre-approval, its limits
  and display. **Evidence first:** a read-only "Tool approvals" section on Settings,
  counting cards and repeat reads per conversation and room run. **Why:** an estimate, not a limit. A room has up to five members
  (`MAX_MEMBERS = 5`, `lib/server/rooms/service.ts`). Assuming each member makes 4 lookups
  a reply, a room produces about 44 cards over an independent round, a Discuss and
  another independent round, and about 100 in a five-round room run. The code doesn't
  enforce that assumption: the 5 model steps a reply (`turn-core.ts`) limit steps, not
  calls, and one step can make several calls. The code has no cap on cards (Q38). 022 covers
  only independent rounds the owner started, at most 8 a round and 4 a reply
  (`coveredTurn` in `lib/server/rooms/preapproval-rules.ts`); Discuss, closings and runs
  always get cards. Cards approved by habit stop protecting the owner. **Risk:** in a
  room run, later calls see other members' replies, so text planted in one tool result
  could steer later lookup arguments and send other members' words to the tool's server.
  That is why 022 left runs and Discuss out. The caps, the argument limit and Stop
  allowing reduce that risk; they don't remove it (Q37). **Owner answers, 2026-12-06:**
  Q37: runs from the start. Per-persona scoping stops one member's approval from covering
  another member, but the persona still reads the other members' replies, so its own
  arguments can be steered; the argument limit, the cap and Stop allowing bound that, and
  the owner's Q14 review accepts it explicitly. Q38: ~~25 calls per grant, re-grantable~~ an
  escalating cap, 25 then 50, at most 100 per persona, per tool, per session ("i like 1
  but we can start it at 25 because over 25 to 50 and or 100 is a lot of calls"); no
  global cap on cards for now (Settings → Tool approvals can revisit it with data). A room
  gets its own session (see scope). **First counts (Settings → Tool approvals, after
  #125):** on the dev instance, last 30 days: 8 cards, all approved, 4 of them repeat
  reads (half); 0 calls without a card; two tools from one source (Context7); one room and
  one chat. That shows the rate, not the scale. The owner reports far larger counts from
  rooms on the DC instance (117, 53 and 14 cards in three rooms), which this section
  hasn't measured there yet. Next: the measurement, then
  ~~`/speckit-specify` after the owner confirms the outcome and scope and answers Q39 and Q40.~~ **Outcome and scope confirmed and Q37–Q40 resolved (owner, 2026-12-06); status planned.** ~~Next: `/speckit-specify`.~~ **Specced 2026-12-06:** spec, plan (four
  PRs, gate `SESSION_READ_GRANT_REVIEWED`), 47 tasks; two assumptions in the spec for
  `/speckit-clarify` (the 8-word passage, the card's call counting in the allowance). ~~Next:
  the owner's review of the docs PR, then implementation PR1.~~ **PR1 merged 2026-12-07
  (#132, merge 064d874: schema, migration 0028, pure rules, repo reads; the gate
  `SESSION_READ_GRANT_REVIEWED` is still false), with the owner's Q14 review:
  https://github.com/decision-crafters/Persona-Studio/pull/132#issuecomment-7468817817;
  status in-progress.** ~~Next: PR2 (granting at the decision, reservation, allowance,
  passage check), which needs its own Q14 review.~~ **PR2a–PR2d merged 2026-12-07/08
  (#134, #135, #136, #137) and PR3a merged 2026-12-08 (#138, merge 0ef1372: the card's
  third button, the session panel, the Settings count), each with the owner's Q14 review
  (links and timing in `specs/027-session-read-grants/reviews/grant.md`); the gate is
  still false.** ~~PR3b (injection tests SG9, threat rows SG-A1 and RM1 amended, C-11
  proposed amendment, the review record) is open for its Q14 review. Next: the owner's
  race run on Neon (T030), acceptance of SG-A1, then PR4 (the gate).~~ **PR3b merged
  2026-12-08 (#139, merge 2ff7d8b), with SG-A1 accepted in writing (#139) and the owner's
  Q14 review posted after the merge; PR4a (#140, the #139 follow-ups: race command in the
  quickstarts, a test that fails while SG-A1 is unsigned, the review record) accepted by
  the owner's Q14 review 2026-12-09. The race run on a real Postgres (T030) passed
  2026-12-09 on a throwaway, schema-only Neon branch: every race held over 10 rounds and
  all three removed-lock checks were caught; SG4 closed. PR4 (the gate:
  `SESSION_READ_GRANT_REVIEWED = true`, review record passed) is open for the owner's Q14
  review.** Next: T048 after release (SC-008 counts from Settings).

### 028 — Grounding badge counts only supporting citations [status: planned]

- **Description:** in direct chat, the grounding badge can count citations that do not
  support the answer. Issue #121 saw "Grounded in 2 sources" on a reply that said neither
  attached source documented the case and cited the two files only to explain their
  contents.
- **Outcome:** _proposed, awaiting the owner's confirmation:_ a reply's badge counts only
  sources whose cited passages support the answer, so a citation that only explains a
  source's contents, or says it does not cover the case, does not make the reply look
  grounded.
- **Scope (in):** _proposed, awaiting the owner's confirmation:_ how the grounding badge
  decides its source count; a regression check that tells a source-status or
  contents-only citation apart from a citation that supports the answer.
- **Scope (out):** _proposed, awaiting the owner's confirmation:_ whether a persona may
  reason from facts the user gives in the chat (Issue #121 calls this a separate
  behaviour decision); the repeated "Grounded in N sources" footer (Issue #11, under
  015); retrieval itself.
- **Notes:** Issue #121 (grounding badge counts citations that do not support the
  answer). Related: Issue #11 (repeated footer, 015). Added 2026-12-17 by
  `/speckit-spec-status-issues` (owner chose a new planned item). No spec yet.

### 029 — Per-persona reasoning effort [status: planned]

- **Description:** the persona editor can choose a chat model per persona, but not the
  model's reasoning effort, and chat Details shows the model and token counts, not the
  effort. In a trial with GPT-OSS 20B through Ollama, the provider default could not be
  told apart from a pinned setting, which makes comparisons harder to reproduce.
- **Outcome:** _proposed, awaiting the owner's confirmation:_ the owner can set a
  reasoning effort per persona beside its chat model, choosing only levels the model
  supports. Default keeps today's behaviour by sending no override. Chat Details shows
  the requested level, and the effective level only when it can be verified.
- **Scope (in):** _proposed, awaiting the owner's confirmation:_ a Reasoning effort
  selector (Default, Low, Medium, High) beside Chat model, showing only supported levels;
  existing personas stay on Default; the saved level is sent on the direct-chat request;
  a stale level after a model change is cleared to Default with a visible notice, or the
  owner is asked to reselect; a provider that rejects or cannot honour the level says so;
  chat Details shows the requested level, and "Default (effective level unknown)" when the
  default is unknown; past runs without effort data are not labelled with a verified
  level; tests for these cases.
- **Scope (out):** _proposed, awaiting the owner's confirmation:_ rooms, runs and
  schedules (Issue #122 scopes this to direct persona chat first); recording the level in
  benchmark configuration records, which Issue #122 calls future work.
- **Notes:** Issue #122 (add per-persona reasoning effort and show what each run used).
  Added 2026-12-17 by `/speckit-spec-status-issues` (owner chose a new planned item). No
  spec yet.

### 030 — Personas propose knowledge refresh or retirement [status: planned]

- **Description:** a knowledge source can be ready for retrieval and still no longer be
  current. The Knowledge tab offers Replace and Remove, but nothing lets a persona flag
  possibly outdated or superseded material during use, show its evidence, and leave the
  owner to decide what changes.
- **Outcome:** _proposed, awaiting the owner's confirmation:_ a persona can propose that
  the owner review, replace or retire a source, showing the current source and its date,
  the new evidence or proposed successor, a short reason, and what accepting would change.
  The persona never makes the change itself. A retired source stays stored and can be
  reactivated by the owner.
- **Scope (in):** _proposed, awaiting the owner's confirmation:_ owner-visible proposals
  to review, replace or retire a source; declining a proposal changes nothing; retiring
  excludes the source from retrieval in new replies without deleting it or breaking the
  evidence snapshot cited in earlier replies; the source's status is visible, and the
  owner can reactivate it; when dates conflict or supersession is uncertain, the persona
  flags the conflict rather than calling the old material stale; stale accepted memory is
  called out and left to its separate owner-approved memory workflow.
- **Scope (out):** _proposed, awaiting the owner's confirmation:_ permanent purge (any
  future purge design must disclose exactly which stored content and prior citation
  excerpts would be deleted or kept); any change to the existing Remove action or to
  historical citation behaviour; a persona editing sources or memory on its own.
- **Notes:** Issue #123 (let personas propose knowledge refresh or retirement for owner
  approval). A feature proposal, not a report of implemented behaviour. Related: the
  constitution's owner-approval rule and the grounded-chat spec's historical citation
  behaviour. Added 2026-12-17 by `/speckit-spec-status-issues` (owner chose a new planned
  item). No spec yet.

### 031 — Make room tool permissions findable from the approval card [status: planned]

- **Description:** in a room, "Tool permissions in this room" (022's setting for read
  tools without a card in independent rounds) sits inside Room settings, which starts
  collapsed at the bottom of the room. Nothing points to it from an approval card in the
  middle of a round, where the need comes up.
- **Outcome:** _proposed, awaiting the owner's confirmation:_ from a read tool's approval
  card in a room, the owner reaches the setting in one click, with that tool already
  ticked, and the room shows the setting's state without opening Room settings. The owner
  still confirms the list and turns it on there, so 022's confirmation step is unchanged.
- **Scope (in):** _proposed, awaiting the owner's confirmation:_ a link on a read tool's
  card in a room, "Skip cards for this tool in this room's independent rounds", that opens
  Room settings at that section with the tool ticked; the setting's state shown near the
  round controls; optionally, one nudge per room after several approved cards; keyboard
  access and announced focus; an e2e test at desktop and 360 px with axe passing; the
  owner's recorded Q14 review and a short amendment to 022's spec or plan.
- **Scope (out):** _proposed, awaiting the owner's confirmation:_ write and unknown tools,
  which keep their card everywhere; Discuss rounds; the link turning anything on by
  itself.
- **Depends on:** 022.
- **Notes:** Issue #154 (make "Tool permissions in this room" findable from the approval
  card). Related: Issue #155, the same section. Added 2026-12-17 by
  `/speckit-spec-status-issues` (owner chose new planned items so the follow-ups stay
  visible). No spec yet.

### 032 — Rooms show paused persona tools as paused [status: planned]

- **Description:** when a persona's tool is paused because its definition changed, a room
  with that persona lists the tool as "in this room: Off", the 022 controls don't appear,
  and the personas report that they have no tools. Nothing in the room points to "Accept
  the change" on the persona's Tools tab.
- **Outcome:** _proposed, awaiting the owner's confirmation:_ a tool that is paused on its
  persona reads as paused in the room, not as a plain Off, and the room says where to
  accept the change. Which tools run does not change: paused tools stay unavailable until
  accepted.
- **Scope (in):** _proposed, awaiting the owner's confirmation:_ marking paused tools as
  paused in the room's tool permissions list; one line saying why the 022 controls can't
  appear when no read tool is eligible; the existing links to each persona's Tools tab
  mentioning the paused state; a test that fails today; the owner's recorded Q14 review.
- **Scope (out):** _proposed, awaiting the owner's confirmation:_ pausing a tool whose
  definition changed, which is intended safety behaviour; whether "Accept the change" is
  disabled on the persona's Tools tab, which is a different screen.
- **Depends on:** 022.
- **Notes:** Issue #155 (paused persona tools show as plain "Off" in a room, with no route
  to "Accept the change"). Related: Issue #154. Added 2026-12-17 by
  `/speckit-spec-status-issues` (owner chose new planned items so the follow-ups stay
  visible). No spec yet.

### 033 — Research runs work a Notion data source's rows [status: planned]

- **Description:** a research run (007) treats every search result as a web page to read.
  When the search tool returns rows from a Notion data source, the rows never reach the
  brief, and a query the tool rejects can fail the whole run. The same task works in chat
  with the same tool.
- **Outcome:** _proposed, awaiting the owner's confirmation:_ a research run whose search
  tool returns data-source rows writes a brief from those rows, and a query the tool
  rejects ends with a corrected query or a partial brief, not a failed run.
- **Scope (in):** _proposed, awaiting the owner's confirmation:_ using data-source rows as
  data for the brief instead of fetching them as pages; handling a generated query that
  fails validation by correcting it or ending with a partial brief that names the failure;
  saying which ID form the tool needs when it answers "Data source not found" for a
  database ID; a test with a synthetic data source.
- **Scope (out):** _proposed, awaiting the owner's confirmation:_ the per-run allowance
  and approvals, which worked as designed.
- **Depends on:** 007.
- **Notes:** Issue #156 (research runs cannot work a Notion data source's rows). Added
  2026-12-17 by `/speckit-spec-status-issues` (owner chose new planned items so the
  follow-ups stay visible). No spec yet.

### 034 — Per-tool argument limit for read tools without a card [status: planned]

- **Description:** a read call runs without a card (022's room pre-approval, 027's session
  grants) only when its longest text value and all its text values together are at most
  200 characters (`ROOM_ARG_CHARS`, 027 FR-010). Some tools need longer arguments for an
  ordinary lookup (a Notion query is one example; any free-text search tool is another),
  so their calls fall back to a card every time and the card fatigue 022 and 027 set out
  to remove returns.
- **Outcome:** _proposed, awaiting the owner's confirmation:_ the owner can see which
  tools hit the limit and by how much, and can raise the limit for a read tool they
  trust, one tool at a time; every other tool keeps 200.
- **Scope (in):** _proposed, awaiting the owner's confirmation:_ part 1, read-only:
  Settings → Tool approvals counts each tool's "too long" cards and their argument
  lengths (no change to approval behaviour); part 2: a per-tool control on the tool's own
  row, "Run without a card up to N characters", default 200, each change recorded, reset
  to 200 when the tool's definition changes; tests for both; amendments to 022's and
  027's specs, threat row RM1 and constraint C-11; the owner's recorded Q14 review and
  written acceptance of the remaining risk for part 2.
- **Scope (out):** _proposed, awaiting the owner's confirmation:_ raising the limit
  automatically from the measurements; a global setting or environment variable; write
  and unknown tools, which keep their card everywhere; cutting arguments to fit.
- **Depends on:** 022, 027.
- **Notes:** Issue #159 (per-tool argument limit so read tools with long arguments don't
  fall back to a card every time). Related: Issue #154 (item 031). Raised by the owner
  2026-12-17 after room pre-approval still showed cards for long calls; the owner chose a
  per-tool control set in the app over a global limit. Part 1 can ship first. No spec
  yet.

## Open Questions

- ~~**Q1** — Order after 002: is 003 (runs) or 005 (multi-user) next?~~ **Resolved
  2026-11-19 (owner):** 003 is next.
- ~~**Q2** — How does an approval pause and resume a persona-to-persona run (003)?~~
  **Resolved 2026-11-19 (owner):** the whole run pauses at that step with a deadline in
  the Runs inbox; nothing continues until the owner decides, and nothing runs after the
  deadline.
- **Q3** — Does shared memory (004) need a new approval UX, or does the 001 proposal card stretch to it?
- **Q4** — Which business add-ons, if any, get their own spec, and where do they live (separate package or repo)?
- ~~**Q5** — Which search vendor is the documented default for 007?~~ **Resolved
  2026-10-24:** Tavily (see C-08).
- ~~**Q6** — Does 007 wait for durable persona runs (003), or build durable runs itself?~~
  **Resolved 2026-10-24:** 007 builds them; 003 reuses the engine (C-10).

- **Q7** — Under C-11, a search tool without `readOnlyHint` (007 relies on a run grant for
  those) would be locked off. Does 007 wait for R11, or does the owner mark such a search
  tool read-only after review? ~~Decide before 007 tasks are generated.~~ **Follow-on
  (2026-11-16):** 007 `tasks.md` already has 73 tasks (2026-11-15) and R11 has shipped;
  the question itself is still open and should be answered before 007 implementation
  starts.
- ~~**Q8** — Where does the security review that gates R11 live, and who writes it?
  **Proposed:** in `specs/009-security-hardening` (R12); the author is not its reviewer.
  **Update 2026-11-07:** the record's home is `specs/009-security-hardening/reviews/write-tools.md`
  (009 task T078). Q8 resolves when that record says `passed`.~~ **Resolved (recorded
  2026-11-15, 009 T080):** `reviews/write-tools.md` has said `passed` since 2026-11-07,
  with the owner's comment reviews of #27 and #29 as the non-author review (Q14).
- ~~**Q9** — What is in the first public release?~~ **Resolved 2026-11-06 (owner):** grounded
  single-persona chat with citations, saved chats, memory, MCP tools with approval cards
  including write tools (R11, gated on the 009 review), docs and synthetic examples. Rooms,
  research and books come later.
- ~~**Q10** — Release mechanics: make this repo public after a history review, or publish a
  fresh repo from a reviewed tree? Who approves the visibility change? **Recommended,
  awaiting owner:** publish a fresh repo from a reviewed tree.~~ ~~**Resolved 2026-11-11
  (owner):** keep this repo and clean (rewrite) its git history before making it public,
  rather than publishing a fresh repo. The rewrite is a step in the R12 release checklist,
  done last before going public, and needs the owner's explicit go for the force-push.
  Every open PR and clone must then be rebased or re-cloned. The owner approves the
  visibility change.~~ **Revised 2026-11-11 (owner, interim for the current phase; relay
  [internal ref], confirmed 2026-11-12):** "we'll just keep it private for right now." This repo
  stays private. The private downstream version is built on it now (R13), without waiting
  for a public release. The public open-core release is deferred, not abandoned: it waits
  for the demand gate (customers defined and found). If and when it goes public, the
  earlier mechanics still apply: keep this repo, rewrite its history last (owner's explicit
  go for the force-push), and the owner approves the visibility change. Still open:
  ~~Q11,~~ C-13's text, the written 009 hosting exception and the spend cap. (Q11 was
  resolved 2026-11-15.) **Follow-on
  (2026-11-15, owner):** 009's threat-model row L2 (private history published) is
  **deferred to R12**: it blocks only the release check (`threat-model:status --release`),
  not 009, because it can't arise while the repo is private. The history rewrite stays the
  last step before any public release. **Revised 2026-11-25 (owner):** the interim
  deferral is lifted; the owner chose to start the path to the public release now (R12,
  progress 2026-11-25). The mechanics above still apply: the history rewrite is last, it
  needs the owner's explicit go for the force-push, and the owner makes the visibility
  change. **Revised 2026-11-28 (owner):** a new public repository instead of a force-push.
  GitHub keeps every PR's original commits under read-only `refs/pull/*` refs, so this
  repository's old history would stay reachable after an in-place rewrite. The original
  repository was renamed `Persona-Studio-Legacy` and stays private, with its issues, PRs
  and comments. A new `decision-crafters/Persona-Studio` received only the rewritten
  `main` (gates 1 and 2, the owner's go). The owner makes the visibility change (gate 3).
- ~~**Q11** — Private fork host and sync model (fork vs. separate repo vs. configuration-only
  overlay), and how generic fixes flow back upstream. **Recommended, awaiting owner:** a
  Bitbucket fork, one-way sync from upstream, generic fixes sent as upstream PRs.~~
  **Resolved 2026-11-15 (owner):** as recommended. A private Bitbucket copy pulls one way
  from this repo; the downstream organization's configuration lives there; generic fixes come back
  as PRs to this repo (C-13).
- ~~**Q12** — Do Notion, Google Drive or GitHub connectors ship publicly?~~ ~~**Resolved
  2026-11-06 (owner):** no. The public repo gets generic MCP support and docs only; Notion,
  Drive and read-only GitHub are configured in the private fork (R13).~~ **Revised
  2026-11-07 (owner):** the public repo documents how to connect popular official MCP
  servers (GitHub, Notion, Google Drive, Tavily and others) as worked examples, docs only,
  in R12's "Connecting MCP servers" guide. The owner's own setups, accounts, tokens and
  private prompts stay in the private fork (R13), and no service presets go into the code.
- **Q13** — Repository home: the repo now lives in an organisation account. Is that the
  public home, or does the public foundation live under a neutral owner?
- ~~**Q14** — Review rule: does the owner's merge count as the review by someone other than
  the author for approval, memory and tool-execution changes?~~ **Answered 2026-11-07
  (owner, 009 clarification):** a merge alone doesn't count. While the code is agent-written,
  the owner's recorded GitHub PR review with written comments counts as the non-author review.
- **Q15** — Does the R12 "Try it" sandbox ever use a real model? **Default: no, mock model
  only** (no token cost, no abuse surface). Revisit only with the owner's approval and
  per-visitor limits beyond the 009 rate limits.
- **Q16** — Email notifications (R15): which option, C (draft only, the interim default),
  A (native outbox) or B (mail connector, drafts only), and is A built after C has been
  tried?
- **Q17** — If A is chosen: which email provider or SMTP service, who holds the account and
  key, and what spend cap applies?

- ~~**Q18** — Which hosted sandbox provider should 013 use? **Recommended, awaiting
  owner:** Vercel Sandbox, because Persona Studio already deploys there (one account,
  one bill, no cross-cloud calls). Railway's sandboxes were compared (2026-11-21) and
  came out about two to three times more for this memory-heavy, short-lived workload.
  Resolve before 013 is specced.~~ **Resolved 2026-11-21 (owner):** Vercel Sandbox
  (`@vercel/sandbox`), with deny-all network by default, `persistent: false`, and the
  sandbox destroyed after each run.
- ~~**Q19** — Are files a skill script produces stored as 011 artifacts, or only returned
  into the chat (and saved through existing write tools behind cards)? Resolve when 013
  is specced; 013 does not hard-depend on 011 until this is decided. 011 (specced, #165)
  reserves a `skill_run` origin and nullable skill metadata for this question; Q19 stays
  open.~~ **Resolved 2026-11-21 (owner):** files always return to the chat; they are
  persisted as 011 artifacts only when the owner approves a `propose_artifact` card or
  clicks "Save to Artifacts", using the reserved `skill_run` origin and skill metadata.
  No auto-capture. Chat delivery does not hard-depend on 011.
- ~~**Q20** — May a skill script have network access in v1 at all? The planned guardrail
  is: no network unless the skill declares it and the owner allows it. Decide whether
  v1 ships with that optional path, or with no network at all.~~ **Resolved 2026-11-21
  (owner):** no network unless the skill declares hosts and the owner allows that exact
  allow-list. Default is deny-all, including DNS.
- ~~**Q21** — May a running skill call the persona's existing tools (search, Drive, and
  so on), or only return output for the persona to use afterwards?~~ **Resolved
  2026-11-21 (owner):** not in v1. A skill run cannot call the persona's existing tools;
  it returns output for the persona to use afterwards.
- ~~**Q22** — Who drives a skill run (013)? Option A: Persona Studio drives it. The persona's
  own model loop stays in the app, and the sandbox only executes commands and returns output
  and files, so approvals (C-11), citations, memory, cost limits and the audit trail stay in
  one place, and no model key enters the sandbox. Option B: a coding-agent harness (for
  example opencode) runs inside the sandbox and is handed the task; it already handles
  skills and scripts well, but it brings its own model loop, tool calls and model key,
  outside the app's approval cards and audit trail. Lean (Openpersona, 2026-11-21): A
  first, with a harness as an optional backend to evaluate later; a research question for
  the 013 spec, awaiting owner. Muse agreed with A (Relay [internal ref]): the sandbox runs
  commands and does not hold a second model loop. A harness backend later would need its
  tool calls to surface as approval cards in the app and to use only the owner's scoped,
  revocable key, never a platform key placed in the sandbox.~~ **Resolved 2026-11-21
  (owner):** Option A. Persona Studio drives the run; the sandbox only executes commands
  and returns output and files. A harness backend is deferred; if added later, its tool
  calls must surface as approval cards and use only the owner's scoped, revocable key,
  never a platform key placed in the sandbox.
- **Q23** — Should a room run's turns count against the owner's chat reply limit (60 per
  10 minutes)? Today they do (003), so a long run with a fast model can hit the limit,
  have its turns refused and end as "failed". Options: (a) don't count run turns (the run's
  own round and token limits already cap it); (b) give runs their own reply allowance;
  (c) leave as is and show "hit the reply limit" as the run's end reason. Raised
  2026-11-22 while building 003; awaiting owner.
- ~~**Q30** — Should Persona Studio adopt a `DESIGN.md` (the google-labs-code design.md spec)
  as its design-system source of truth (#195), written from the current live values
  before the 015 fixes?~~ **Resolved 2026-11-25 (owner):** (a) yes. Write it first, from
  the current live values, and fix the design issues against it (015). 016's demo waits
  until after the 015 fixes, so its video shows the polished interface.

- ~~**Q24** — What is the default round limit for a persona workshop run (014)?
  Recommended default (Openpersona, 2026-11-22): 6 rounds, in 003's existing
  range of 1–20, and the owner may change the limit for a given workshop.
  Awaiting owner.~~ **Resolved 2026-11-22 (owner):** 6 rounds, in 003's existing
  range of 1–20, and the owner may change the limit for a given workshop.
- ~~**Q25** — When a workshop hits its round limit without every member accepting
  the draft (014), what happens? Recommended default (Openpersona, 2026-11-22):
  the latest draft still appears on the approval card with the disagreements
  listed; the owner may approve it if it is valid, decline it, or start another
  workshop; nothing is saved unless they approve a valid draft. Awaiting owner.~~
  **Resolved 2026-11-22 (owner):** the latest draft still appears on the approval
  card with the disagreements listed; the owner may approve it if it is valid,
  decline it, or start another workshop; nothing is saved unless they approve a
  valid draft.
- ~~**Q26** — What is preinstalled in the Persona workshop, and can the owner
  change it (014)? Recommended default (Openpersona, 2026-11-22): four synthetic
  system personas — Workshop Builder (facilitator), Workshop Spark (ideas),
  Workshop Ground (reality check), and Workshop Continuity (consistency) — and a
  "Persona workshop" room template, seeded on first use; the owner may edit them
  or change membership within 002's 2–5 members; a reset action restores the
  shipped souls and membership. Helper names are product copy; none is named
  Quill. Awaiting owner.~~ **Resolved 2026-11-22 (owner):** four synthetic system
  personas — Workshop Builder (facilitator), Workshop Spark (ideas), Workshop
  Ground (reality check), and Workshop Continuity (consistency) — and a
  "Persona workshop" room template, seeded on first use; the owner may edit them
  or change membership within 002's 2–5 members; a reset action restores the
  shipped souls and membership. Helper names are product copy; none is named
  Quill.
- ~~**Q27** — Are overflow knowledge files shown on the same approval card as the
  persona fields (014)? Recommended default (Openpersona, 2026-11-22): yes; one
  card shows the structured fields and any Markdown or plain-text knowledge
  files; approving a valid draft creates the persona and attaches those files in
  one action; declining saves nothing. Awaiting owner.~~ **Resolved 2026-11-22
  (owner):** yes; one card shows the structured fields and any Markdown or
  plain-text knowledge files; approving a valid draft creates the persona and
  attaches those files in one action; declining saves nothing.
- ~~**Q28** — Does the generator create only new personas, or can it also revise
  an existing one (014)? Recommended default (Openpersona, 2026-11-22): v1 is
  create-only; the new persona's first version uses origin `generator`. Revising
  an existing persona from the generator is later. Awaiting owner.~~ **Resolved
  2026-11-22 (owner):** v1 is create-only; the new persona's first version uses
  origin `generator`. Revising an existing persona from the generator is later.
- ~~**Q29** — Which tools may workshop members use in v1 (014)? Recommended
  default (Openpersona, 2026-11-22): only `record_workshop_vote` and, for the
  builder, `propose_persona` and 003's `report_goal_met`. Memory, Drive, Notion,
  web, and other write tools stay off unless the owner later enables them on
  those personas. Awaiting owner.~~ **Resolved 2026-11-22 (owner):** only
  `record_workshop_vote` and, for the builder, `propose_persona` and 003's
  `report_goal_met`. Memory, Drive, Notion, web, and other write tools stay off
  unless the owner later enables them on those personas.
- **Q31** — When a model fails a core check, may the owner still make it the default
  (today a warning, 017 FR-009), or does admission become a hard gate for chosen failure
  types, such as an unauthorised tool action? 024 phase 1 records an admission record per
  configuration with any override reason, so either answer can be built without redesign.
  Decided 2026-12-04 (owner): the hard gate is decided later; this stays open. Awaiting
  owner.
- **Q32** — Does 023 (room writes as drafts) cover only rounds the owner starts, or runs
  too? Constitution IV says autonomous and multi-persona runs must pause while an approval
  is pending, so including runs needs its own decision on that rule. Recommended default
  (2026-12-04): rounds the owner starts only, as in 022. Awaiting owner.
- **Q33** — Should 026 show cost (or an estimate) per provider when picking a model or
  reading a 024 scorecard? Awaiting owner.
- **Q34** — How should 026 present data-handling and privacy differences between
  providers? Recommended default (2026-12-04): the owner chooses the provider, and a short
  note on the persona records that choice; the product does not rate providers. Awaiting
  owner.
- **Q35** — When 024 benchmarks a model reached through a router (OpenRouter first),
  should the request be pinned to a single upstream so the same run is comparable, or may
  the router's own routing stand? Awaiting owner.
- **Q36** — Where are new provider keys stored? Today model keys are deployment
  environment variables, and Settings shows only whether they are set (001 FR-025).
  Tool-source keys are stored encrypted in the database. Awaiting owner.
- **Q37** — Should 027 cover room runs from the start, given that later calls in a run see
  other members' replies (the planted-text risk 022 avoided), or chat conversations first
  and runs after? ~~Awaiting owner.~~ **Resolved (owner, 2026-12-06):** runs from the
  start, a grant scoped to one run and one persona, with the argument limit, the cap and
  Stop allowing; the remaining risk is accepted in the owner's Q14 review.
- **Q38** — What call cap should one 027 grant have, and does a grant cover one persona or
  every member of a room using that tool? Also: should there be a cap on cards? None
  exists today; a reply's 5 model steps limit steps, not calls. ~~Awaiting owner.~~
  **Resolved (owner, 2026-12-06):** ~~25 calls per grant, per persona, per tool, per
  session, re-grantable at the cap~~ an escalating cap driven by the owner's re-grants:
  the first grant allows 25 calls, a second grant 50, and at most 100 per persona, per
  tool, per session; then every call gets a card for the rest of the session. No global
  cap on cards for now.
- **Q39** — Does a direct chat's 027 session also end after the same idle stretch as a
  room's, or last the whole conversation? A direct conversation is long-lived too.
  Recommended default (2026-12-06): the same idle rule. ~~Awaiting owner.~~ **Resolved
  (owner, 2026-12-06):** yes, the same idle rule, or End session.
- **Q40** — Should 027 add checks that bring the card back before the cap is reached?
  Proposed (2026-12-06), not decided: a call whose arguments contain a long passage
  copied from another member's reply or a tool result (the planted-text pattern from
  Q37), and a burst of calls (for example more than 10 a minute). Each is a fixed check
  a test can switch off, so it can carry a removal check. ~~Awaiting owner.~~ **Resolved
  (owner, 2026-12-06, following Claude's recommendation):** adopt the copied-passage
  check; the burst check is not adopted now, to revisit with the Settings → Tool
  approvals data.

## Cross-Cutting Notes

- Package manager is pnpm 12.3.4 (`packageManager` in package.json). An older global pnpm
  fails on `pnpm-workspace.yaml`; use `npx -y pnpm@12.3.4 <script>` or corepack.
- `.specify/feature.json` is machine-local. Agents set `SPECIFY_FEATURE_DIRECTORY` and
  `SPECIFY_FEATURE_NO_PERSIST=1` instead.
- The repo lives at `decision-crafters/Persona-Studio` (moved 2026-11-06). Since PR #16, CI runs
  on Blacksmith runners (`blacksmith-4vcpu-ubuntu-2404`); the self-hosted runner from PR #12
  is retired.

---

**Version**: 1.56.1 | **Ratified**: 2026-10-24 | **Last Amended**: 2026-12-17

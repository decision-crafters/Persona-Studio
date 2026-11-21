# Source finder grant review (007 US5, research R14; Q14)

A source finder (or its status tool) that asks for a card stayed off
(`RESEARCH_FINDER_GRANT_REVIEWED = false` in `lib/server/mcp/policy.ts`) until **Outcome**
below says `passed`. A test (`tests/unit/research-finder-grant.test.ts`) ties the literal to
this record: it may be `true` only while the record says `passed`. Nothing in the
environment, the database or content can switch it on. Only a PR that links the passed
review may change it.

## Scope

**What changes when it's on:** when the owner starts a research run, they may choose one
research tool (for example `tavily_research` or `firecrawl_agent`) as its source finder, and
for one that works in the background, its status tool. With the grant, "Allow one call to
`<tool>` in this run (and calls to `<status tool>` to check on it for up to 5 minutes)", the
run calls them without a card, for that run only. Every enabled tool asks for a card today,
so without this grant no finder can be used.

| PR      | Part                                                                                                  | Touches approval / memory / tools?      |
| ------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------- |
| this PR | US5b: `listFinderTools`, the finder grant in `startResearchRun`, `findSources` and `pollFinder` steps | **yes, tool permission (needs review)** |

## What the reviewer should confirm

1. **Called at most once per run.** The finder is claimed once (`finder_used`) before it is
   called, so a retried or replayed step never calls it again. Its status tool is called only
   while the job is running, with durable waits between checks, and never after 5 minutes.
2. **Only addresses are kept.** The finder's report text is discarded: never stored, shown or
   used in the brief. Only its `https` page addresses are kept, at most the run's page limit,
   without private, loopback, link-local or internal ones; each is still read through the
   built-in reader's address check.
3. **Suggestions are untrusted.** They reach the persona as "suggested pages (untrusted)". The
   persona reads each page and notes only quotes that are verified against the page.
4. **Never a write tool, and only research tools.** Finders are chosen by name (`research`,
   `agent`, `deep`); a status tool must come from the same service. Write, switched-off,
   disabled-source or drifted tools are refused, with or without a grant.
5. **A changed tool loses the grant.** The finder's and status tool's fingerprints are stored
   when granted and re-checked before each call.
6. **The saved permissions are unchanged,** and nothing outside the run can use the grant.
7. **Explicit consent.** Without `finderGrant: true` from the owner's start action, a finder
   that needs a grant is refused (`needs_grant`). While this gate is off, it is refused
   (`grant_not_reviewed`), and a run already holding a grant doesn't call it.
8. **A failing finder doesn't fail the run.** It records why it gave no pages, and the run
   goes on with search alone.

Threat-model rows (written in PR8, T061): RR2 (planted instructions), RR7 (a grant broader
than one run), and the finder rows.

## Record

| Field    | Value                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ                                                  |
| Reviews  | [Owner's Q14 comment review on #155](https://github.com/decision-crafters/Persona-Studio/pull/155#issuecomment-7066013816), recorded after merge |
| Findings | None. The comment accepts all eight points above, as built                                                                                       |
| Outcome  | **passed**                                                                                                                                       |
| Date     | 2026-11-21                                                                                                                                       |

The review passed: the follow-up PR to #155 added the link above, set Outcome to
**passed**, and switched `RESEARCH_FINDER_GRANT_REVIEWED` to `true` in the same change.

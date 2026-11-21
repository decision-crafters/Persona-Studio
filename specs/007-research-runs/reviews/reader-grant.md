# Fallback reader grant review (007 US5, research R14; Q14)

A fallback reader that asks for a card stayed off (`RESEARCH_READER_GRANT_REVIEWED = false` in
`lib/server/mcp/policy.ts`) until **Outcome** below said `passed`; it now does. A test
(`tests/unit/research-reader-grant.test.ts`) ties the literal to this record: it may be
`true` only while the record says `passed`. Nothing in the environment, the database or
content can switch it on. Only a PR that links the passed review may change it.

## Scope

**What changes when it's on:** when the owner starts a research run, they may also choose
one page-reading tool (for example `firecrawl_scrape` or `tavily_extract`) as its fallback
reader, and grant it: "Allow up to P calls to `<tool>` in this run, only for pages the
built-in reader can't read", where P is the run's page limit. The run then calls that tool
without a card, for that run only. Every enabled tool asks for a card today, so without
this grant no reader can be used.

| PR      | Part                                                                                             | Touches approval / memory / tools?      |
| ------- | ------------------------------------------------------------------------------------------------ | --------------------------------------- |
| this PR | US5a: `listReaderTools`, the reader grant in `startResearchRun`, the reader branch in `readPage` | **yes, tool permission (needs review)** |

## What the reviewer should confirm

1. **One tool, one run, bounded by the page limit.** A run has at most one reader. It is
   used only after the built-in reader failed on a page, under that page's claim, so it is
   called at most once per page and never past the run's page limit.
2. **Never a write tool, and only a page reader.** Readers are chosen by name (`scrape`,
   `extract`, `fetch`); crawlers, site maps and research agents aren't offered. Write,
   switched-off, disabled-source or drifted tools are refused, with or without a grant.
3. **Addresses are checked first.** A private, internal or non-HTTPS address is refused
   before the reader is called, as for the built-in reader.
4. **A changed tool loses the grant.** The reader's fingerprint is stored when granted; each
   use re-checks it (`runGrantApplies`), and a changed reader leaves the page skipped.
5. **The saved permission is unchanged,** and nothing outside the run can use the grant.
6. **Explicit consent.** Without `readerGrant: true` from the owner's start action, a reader
   that needs a grant is refused (`needs_grant`). While this gate is off, it is refused
   (`grant_not_reviewed`); a run already holding a grant doesn't use it.
7. **What it reads is checked like any page.** Its text is stored as the page's snapshot
   (`fetched_via = reader_tool`) and quotes from it are verified the same way.

Threat-model rows (written in PR8, T061): RR1 (budget overrun), RR7 (a grant broader than
one run).

## Record

| Field    | Value                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reviewer | The owner, by a recorded GitHub comment review, per Q14. The author is an agent, so they differ                                                  |
| Reviews  | [Owner's Q14 comment review on #154](https://github.com/decision-crafters/Persona-Studio/pull/154#issuecomment-7066013406), recorded after merge |
| Findings | None. The comment accepts all seven points above, as built                                                                                       |
| Outcome  | **passed**                                                                                                                                       |
| Date     | 2026-11-21                                                                                                                                       |

The review passed: the follow-up PR to #154 added the link above, set Outcome to
**passed**, and switched `RESEARCH_READER_GRANT_REVIEWED` to `true` in the same change.

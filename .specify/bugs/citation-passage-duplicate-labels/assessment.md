# Bug Assessment: Web-source citation passages repeat list-item text (model names shown twice)

- **Slug**: citation-passage-duplicate-labels
- **Created**: 2026-11-29
- **Source**: https://github.com/decision-crafters/Persona-Studio/issues/20 (host github.com, allowlisted; read with `gh issue view`)
- **Verdict**: valid. The extractor emits nested block elements twice, and a probe with the repo's own `linkedom` shows it for `<li><p>…</p></li>` markup. The code is unchanged on current main. Whether the Help Center page uses exactly that markup is not confirmed (see Open Questions).
- **Severity**: medium. The quoted source passage is the evidence a grounded reply rests on. Here it misquotes the source, and the stored chunks (and so retrieval and the model's context) hold the duplicated text. Nothing is lost or leaked, and the correct source and date still show.

## Report (summarized)

On the deployed app (2026-11-28), a URL knowledge source (an OpenAI Help Center article about retiring GPT-4o) was ingested (Ready, 9 passages). In a room, the persona's citation to "§ Overview" showed an excerpt with each linked model name repeated inline: `GPT-4o GPT-4o GPT-4.1 GPT-4.1 GPT-4.1 mini GPT-4.1 mini …`. The source shows each name once. The reporter says this is separate from the repeated "Grounded in 1 source" footer (legacy #257) and asks for a regression fixture with a linked list item.

## Symptom

- In a web (URL) source's citation passage, each list item's text appears twice in a row.
- Because the drawer renders the passage in a single `<p><mark>`, the `\n\n` between the duplicated blocks collapses to a space, so the copies show inline.

## Reproduction

From the issue (not re-run against the live page here):

1. Add `https://help.openai.com/en/articles/20001051-retiring-gpt-4o-and-other-chatgpt-models` as a persona Knowledge URL and wait for Ready.
2. In a room with that persona, ask when GPT-4o retired from ChatGPT and whether it also retired from the API.
3. Open the persona's citation to § Overview and compare it with the source.

Confirmed locally with a scratch script (no repo change). The script runs the same selector as `htmlToDoc` through the repo's `linkedom` on
`<ul><li><p><a>GPT-4o</a></p></li><li><p><a>GPT-4.1</a></p></li><li><a>GPT-4.1 mini</a></li></ul><table><tr><td><p>cell</p></td></tr></table>`
and gets:
`LI:GPT-4o, P:GPT-4o, LI:GPT-4.1, P:GPT-4.1, LI:GPT-4.1 mini, TD:cell, P:cell`
The `li>p` and `td>p` items come out twice. A `li` with no inner `p` comes out once.

## Suspected Code Paths

- `lib/server/ingestion/fetch-url.ts:107–109`: `querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,td")` matches both an outer block (`li`, `td`, `blockquote`) and the inner `p` inside it.
- `lib/server/ingestion/fetch-url.ts:119–133`: the loop appends each matched element's full `textContent`, so the outer element emits the inner text and then the inner `p` emits it again. Nested lists (`li` inside `li`) and `p` inside `blockquote` duplicate the same way, because the parent's `textContent` already includes the child's.
- `lib/server/ingestion/ingest.ts:36`: URL sources go through `fetchUrlDocument` → `htmlToDoc`, so the duplicated text is what gets chunked, embedded and stored.
- `lib/server/runs/research/steps.ts:866`: research runs use the same `fetchUrlDocument`, so their fetched pages are affected too.
- `components/persona-context-panel.tsx:156–162`: renders `citation.passage` in a `<p><mark>` with normal whitespace. This explains why the copies look inline. It is not the cause.

## Root Cause Hypothesis

Confidence: **high** for the mechanism. It is visible in the code and reproduced with `linkedom`. **Medium** that it is the exact cause for this page: Readability's output for the Help Center article was not captured. Help Center list items commonly wrap their content in `<p>`, and the observed pattern (every item doubled, including "GPT-4.1 mini") matches `li>p` exactly. The duplication happens at extraction, not at render time. The drawer shows the stored passage as it is.

## Proposed Remediation

**Preferred:** In `htmlToDoc`, emit only the innermost block, or skip any matched element that has a matched block ancestor. Either way, each piece of text is emitted exactly once. Concretely, skip an element if `el.querySelector(BLOCKS)` finds a matched descendant, and handle any text the outer element holds outside its child blocks, for example `<li>Intro <ul><li>…</li></ul></li>`. Alternatively, walk only the leaf blocks and collect the direct text of mixed-content parents. Keep headings driving `sections`/`headingPath` as they do now.

**Alternatives:**

- Skip an element when `el.parentElement?.closest(BLOCKS)` is inside `#root`, so only outermost blocks are emitted. This is simpler, but nested list items then merge into one block (their text is still correct, just less finely split).
- Dedupe consecutive identical blocks. This is not recommended: it hides the bug, still duplicates when a parent has extra text, and could drop text that the source really repeats.

**Files likely to change:** `lib/server/ingestion/fetch-url.ts`. Optionally, export the selector or the walker so it can be unit-tested.

**Tests to add or update (tests first, constitution IX):**

- A new unit test (for example `tests/unit/fetch-url-html.test.ts`) calling `htmlToDoc` on fixtures: `ul > li > p > a` (the case the reporter asked for), `td > p`, `blockquote > p`, a nested `ul` inside an `li` with leading text, and plain `li`. Assert each label appears exactly once in `text`, and that `sections`/`headingPath` stay correct for an `h2` "Overview" followed by the list.
- Optionally, an integration case through `fetchUrlDocument` with a stub `fetchImpl` that serves the `li>p` fixture, like the existing setup in `tests/integration/outbound-limits.test.ts`.

## Risks & Considerations

- Sources already ingested keep their duplicated chunks until they are refreshed (`lib/server/actions/knowledge.ts:29` `refreshUrlSource`). After the fix, a refresh changes the text, so existing citations to those sources may show as "changed". [NEEDS CLARIFICATION: should the fix ship with a note or a one-off re-ingest of URL sources?]
- Changing how blocks split changes chunk boundaries for every web source on its next ingest or refresh. This should be acceptable, but retrieval results for those sources will shift.
- Text inside a `li`/`td` that sits outside any inner `p` must not be dropped. The fixtures above cover that.
- Markdown, PDF and text parsers are separate (`parse-markdown.ts`, `parse-pdf.ts`, `parse-text.ts`) and are not affected.

## Open Questions

- [NEEDS CLARIFICATION: the Help Center article's markup after Readability was not fetched here. Confirm it uses `<li><p><a>…</a></p></li>` (or another nesting the selector matches twice), for example by running `htmlToDoc` on a saved copy.]
- [NEEDS CLARIFICATION: confirm the room mode (In turn) is irrelevant. Nothing in the extraction path depends on it.]
- No overlap with existing `.specify/bugs/` entries. The "Grounded in 1 source" footer (legacy #257) is a different issue.

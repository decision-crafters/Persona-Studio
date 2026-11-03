# R3 live check: real model and fake MCP server (quickstart V10-R3, V11-R3)

**Date**: 2026-11-03 · **Commit**: `690058d` (`main`), plus the instruction fix in this PR
**Model**: `ollama:gpt-oss:120b` (Ollama Cloud) · **Tool source**: `pnpm mcp:fake` at `http://localhost:4010/mcp`
**Setup**: `next dev` with a throwaway PGlite database and local blob directory; `EMBEDDING_MODEL=none`; owner and secrets generated for the run and not kept.
**Driver**: a scripted Chromium session that records outcomes and screenshots and makes no assertions. Answers this debrief finding: `roadmap-reviews/debrief-2026-11-03T1905.md` F1.

## Run 1: instructions from `690058d`

| Step                        | Result                                                                                                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V10-R3 Tools tab            | ✅ Connected; `lookup_note` Read (Needs approval / Off); `create_note` locked Off                                                                                     |
| Ask about "Harbor schedule" | ✅ The model called the tool. Card: "Wren wants to use lookup_note from Fake notes · read · Nothing runs until you approve · title: Harbor schedule". Composer locked |
| Decline                     | ✅ "Declined by you · nothing ran"; the persona said its sources don't include the note                                                                               |
| Ask again                   | ❌ **No tool call.** The model replied "May I look up the note titled 'Harbor schedule' using the note-lookup tool?" in plain text                                    |
| Ask about "Broken note"     | ❌ Same: it asked for permission in text and made no call                                                                                                             |

**Cause:** the tool instructions said "If the user declines a call, … do not call that tool again for the same request." After one decline, the model treated every later request as the same request, and it asked for permission in prose even though the approval card is the permission step.

**Fix** (`lib/server/ai/instructions.ts`):

- The approval card is how the user gives permission: call the tool directly and never ask in reply text.
- A decline covers only that call: don't retry in the same reply, but call again when the user asks later.

## Run 2: with the fix (new persona, same server)

| Step                              | Result                                                                                                                                                                                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ask about "Harbor schedule"       | ✅ Card shown (persona, tool, source, argument); composer locked                                                                                                                                         |
| Decline                           | ✅ "Declined by you · nothing ran"; the persona acknowledged without calling again                                                                                                                       |
| Ask again → Approve               | ✅ "Approved by you · completed". Reply: "The note says that the harbor ferry leaves at 07:40 on weekdays and 09:15 on Sundays [T1]." One `[T1]` chip; "Grounded in 1 source"                            |
| Ask about "Broken note" → Approve | ✅ Card: "Approved by you · failed: Notes service is down." Reply: "The note lookup failed, and I don't have any other source that contains its contents." The reply completed and was not marked failed |
| Reload                            | ✅ All three decisions restored with times: "Declined by you · 19:09 UTC · nothing ran", "Approved by you · 19:10 UTC · completed", "Approved by you · 19:10 UTC · failed: Notes service is down."       |
| Token usage                       | ✅ Shown on every reply (for example "768 in · 71 out tokens")                                                                                                                                           |

## Polish noted (for R6, not blocking)

- The reply text renders above the tool card, although the text came after the call.
- An empty bubble appears while a card waits for a decision.
- In the live session, the decision time appears only after a reload (debrief F5).
- `next dev` appends a "nextjs-agent-rules" block to `AGENTS.md`. It was reverted here and not committed; the owner can decide whether to commit it.

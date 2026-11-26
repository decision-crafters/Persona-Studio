# Contract: interface changes (US3–US5)

## US3: accent and creation

| Where                                                           | Before                                                                  | After                                                                                                                                             |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `personaStyle()`                                                | sets `--persona-accent`, `--primary`, `--ring`                          | sets `--persona-accent` and `--persona-accent-text` only                                                                                          |
| Editor Save, chat Send, New conversation, sliders, focus rings  | the persona's colour                                                    | `--primary` and `--ring` everywhere                                                                                                               |
| Identity marks (avatar ring, header name, room chip, card edge) | mixed                                                                   | `var(--persona-accent)`                                                                                                                           |
| Library header                                                  | "New room" (outline), "Quick create" (outline), "New persona" (primary) | **New persona** (primary), **Quick create** (secondary, described by "Quick create starts a persona from just a name."), **Rooms** (outline link) |

## US4: names and details

| Where                             | Before                                                       | After                                                                                                                      |
| --------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Chat footer and transcript kicker | `Live · ollama:deepseek-v4.1-flash`, uppercased in one place | Footer: `Live · DeepSeek V4.1 Flash`. Kicker: the mode only (`A NEW PERSPECTIVE · LIVE`), so the model is named once (PR4) |
| Model picker                      | upstream ids                                                 | display names; the id in a tooltip and in the reply details                                                                |
| Under each reply                  | "1,234 in · 20 out tokens"                                   | nothing; a **Details** disclosure holds the model id and the token counts                                                  |
| Settings                          | env-var names in the definitions and empty states            | plain wording; env-var names in a closed "Details for self-hosting"                                                        |
| Research form                     | tool slugs; "spends the service's credits"                   | the tool's display name; "uses the tool's own allowance"                                                                   |
| Knowledge sources and citations   | possibly a storage or hash-like filename                     | the original file name, for new uploads                                                                                    |

## US5: the #194 bundle

As listed in [research.md](../research.md) R10. Each row has an e2e or unit check (SC-005). The accessible names of changed controls must contain their visible text (AGENTS.md).

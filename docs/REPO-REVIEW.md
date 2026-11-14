# Repo Review: tosin2013/Persona-Studio (read-only)

**Reviewed**: 2026-10-10, `main` @ `77c824c` ("Fix desktop persona accents and honor disabled approval tools", 2026-10-08). History has 3 commits: `acf4703` "Initial commit from v0", `6ff54bd`, and `77c824c`. All are authored under a company account with a `V0-Chat-Id: [removed]` trailer.
**Method**: shallow clone to `/workspace/persona-studio` for reading only. Nothing was pushed, no issues or PRs were opened, and the remote was not modified.

## 1. Framework & versions (`package.json`, `pnpm-lock.yaml`)

- Next.js `16.4.0`, React and React DOM `^19` (lock: 19.2.4), TypeScript `5.7.3`, Tailwind CSS `^4.3.3` through `@tailwindcss/postcss`, `tw-animate-css`, `@base-ui/react` `^1.5.0`, `shadcn` `^4.11.0` (lock: 4.19.0), `@shadcn/react`, `lucide-react` (lock: 1.17.0), `class-variance-authority`, `clsx`, `tailwind-merge`, `@vercel/analytics` 1.6.1. There is also a stray dependency `cn` `^0.4.0`, which is not imported anywhere; `cn` comes from `lib/utils.ts`.
- `"name": "my-project"`, `"private": true`, `packageManager: pnpm@12.3.4`. Scripts are only `dev`, `build`, and `start`. There are **no** lint, test, or typecheck scripts and no test dependencies.
- The project has no AI SDK, database client, MCP client, or auth library.
- `next.config.mjs` sets `typescript.ignoreBuildErrors: true` and `images.unoptimized: true`. `tsconfig.json` sets `strict: true` and the alias `@/*` to `./*`.
- `components.json`: shadcn style `base-nova`, `rsc: true`, base color neutral, CSS variables on, icons from lucide.

## 2. Directory structure

```
app/            layout.tsx, page.tsx, globals.css (1,903 lines)
components/     persona-studio.tsx (679), studio-chat.tsx (84 dense lines), studio-editor.tsx (567), persona-context-panel.tsx (26)
components/ui/  badge, bubble, button, dialog, field, input, label, message, message-scroller, separator, slider, switch, tabs, textarea, tooltip
lib/            personas.tsx (types + mock data + Portrait component), persona-context.ts (mock profiles + derivation helpers), utils.ts (cn)
public/         icons, images/personas.png (sprite sheet for portraits), placeholders
```

## 3. Routing

App Router, but effectively a **single page**. `app/page.tsx` renders `<PersonaStudio/>`, and `components/persona-studio.tsx` switches screens with `useState` `view` (`library | rooms | chat | room | editor | evolution`), using `navigate()` together with `window.scrollTo`. Dialogs (room, workspace, settings, help, about) are selected by one `modal` string. There are no dynamic segments, layouts per section, or deep links. The brand link is `href="#"` with `preventDefault`.

## 4. Components → screens

| Screen                                                                                   | Component(s)                                                    | Notes                                                                                        |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Shell (sidebar, top bar, breadcrumb, toast, dialogs)                                     | `PersonaStudio` in `components/persona-studio.tsx`              | One 679-line client component holding all app state                                          |
| Persona library and room cards                                                           | inline JSX in `persona-studio.tsx`                              | Search, "With updates" filter, sort, cards, empty state                                      |
| Rooms list                                                                               | same JSX, `view==='rooms'`                                      | Shares the library heading                                                                   |
| 1:1 chat and group room                                                                  | `ChatView` in `components/studio-chat.tsx` (`group` prop)       | Canned transcript, simulated streaming, modes, autonomous bar, mention picker, approval card |
| Context panel (Soul, Knowledge, Memory, Tools tabs; source document; shared room memory) | `PersonaContextPanel` in `components/persona-context-panel.tsx` | Source view highlights `<mark>` and focuses it                                               |
| Persona editor (Soul, Knowledge, Memory, Tools, Boundaries tabs)                         | `PersonaEditor` in `components/studio-editor.tsx`               | Import persona.json reads only name, summary, and role                                       |
| Soul evolution                                                                           | `EvolutionReview` in `components/studio-editor.tsx`             | Two hardcoded proposals, diff, preview, version history                                      |
| Portrait avatar                                                                          | `Portrait` in `lib/personas.tsx`                                | Sprite-sheet position from `id % 6`                                                          |

Unused UI primitives: `label`, `separator`, `slider`, `switch`, `tooltip`.

## 5. State management

All state is local React `useState`. There is no context, store, URL state, `localStorage`, or server state. `PersonaStudio` holds `personas`, `rooms`, `view`, `selected`, `room`, `modal`, and similar. `ChatView` holds `messages`, `mode`, `running`, `turns`, `streaming`, `approval` (one string for the whole chat), and `panel`/`source`. `PersonaEditor` holds a `draft` copy. A reload resets everything; the Settings dialog says this explicitly.

## 6. Mock data and its shape (the draft data model)

- `lib/personas.tsx`: `type Persona = { id: number; name; role; summary; sources: number; tools: string[] /* 'notion'|'search'|'drive'|'code' */; evolved: string; color: string /* 'sage'|'blue'|'rose'|'amber'|'stone' */; tag?; values?; guide?; warmth?; directness?; avatar?: number; knowledge?: string[]; permissions?: Record<string,string>; boundaries?: string[]; extraBoundary?; privateMemory?; sharedMemory?; boundaryRules?: string[] }`. It contains six personas (Sage, Atlas, Nova, Theo, Mira, Elliot) and `initialRooms` (untyped: `{ name, description, members: number[], time, mode }`, with **no id**).
- `lib/persona-context.ts`: six `profiles` with `{ accent, values, guide, knowledge[], privateMemory, sharedMemory, tools[] /* 'Notion · Create page' */, quote, reply }`, looked up by `persona.id % profiles.length`, plus `defaultBoundaries` (4 rules). `personaContext()` merges persona overrides with the profile and derives `permissions`; any tool name containing "Create" defaults to "Write needs approval". `personaSources()` synthesizes `SourceDocument { id, title, type, quote, paragraphs[] }`.
- Turn shape in `studio-chat.tsx`: `{ name; text; id: number /* -1 = user */; source?: SourceDocument; approval?: boolean }`.
- Implied entities: Persona, Room (members, mode), KnowledgeSource / SourceDocument, Tool and permission, Memory (private and shared, as single strings), Boundary, Message and Turn, Citation (one per turn), Approval, Soul version and proposal (hardcoded in `EvolutionReview`).
- Data-model problems to fix before persistence:
  - Numeric ids that double as sprite and profile indexes.
  - Two incompatible tool representations.
  - `sources` count is separate from the knowledge list.
  - Memory is free text rather than items.
  - Rooms have no ids.
  - Citations are not tied to passages.

## 7. Backend / API

None. There are no `app/api` routes, route handlers, server actions, `fetch` calls, environment variables, or `.env.example`. Every "tool", "source", and "stream" is simulated in the client.

## 8. Styling & design tokens

`app/globals.css` uses Tailwind v4 (`@import "tailwindcss"`, `tw-animate-css`, `shadcn/tailwind.css`), `@custom-variant dark`, and `@theme inline` mapping to `:root` variables. The theme is dark only: `--background #131515`, `--foreground #e9e9e4`, `--card #1b1d1c`, `--primary #c6db9d`, `--border #30332e`, radii 5/7/9/12px, plus named colors `--sage`, `--blue`, `--rose`, `--amber`. Per-persona accents are hex values in `lib/persona-context.ts` applied through `personaStyle()`, which sets `--persona-accent`, `--primary`, and `--ring` inline. Fonts are Arial for the UI and Georgia for headings. Most styling is hand-written BEM-ish classes (`.persona-card`, `.approval-card`, `.source-document mark`, …) rather than Tailwind utilities. Later fixes are appended near the bottom (lines ~1754–1780). The file has a `prefers-reduced-motion` block and breakpoints at 1450, 1150, 850, and 640px, plus `max-height: 760px`. `app/layout.tsx` forces `className="dark"` and `colorScheme: "dark"`.

## 9. README / license / specs / Spec Kit

There is **no README, no LICENSE, no CONTRIBUTING, no `.specify/` folder, no `specs/`, and no Spec Kit files**. The only product copy is in the UI and the `metadata` in `app/layout.tsx` (title "Persona Studio — Good company. Better thinking.", `generator: "v0.app"`). The deployment's project name does not appear anywhere in the repo. The name mismatch comes only from the Vercel project or domain (a `*.vercel.app` deployment address, not recorded here) and the `package.json` name `my-project`.

## 10. Deploy config

There is no `vercel.json` or Deploy button. `.gitignore` ignores `.vercel/`, `.env*.local`, and v0 sandbox files. `@vercel/analytics` renders only in production. `pnpm-workspace.yaml` contains only pnpm settings (`pmOnFail`, `minimumReleaseAgeExclude` for next). Deploys are presumably done by the v0 to Vercel integration, but no config in the repo confirms this.

## 11. Code-quality issues relevant to wiring a backend

1. `components/persona-studio.tsx` is a 679-line component that owns everything. Its sidebar, top bar, library, rooms, and dialogs need to become a route layout plus pages.
2. `components/studio-chat.tsx` packs the 1:1 and group chat, simulated streaming (`setInterval`), the autonomous loop, and approvals into about 84 very long lines. It should be split into presentational parts with a chat hook seam, and the room logic moved out.
3. The `id % 6` lookups (`personaContext`, `Portrait`) mean user-created personas inherit Sage's profile. `Portrait`'s `aria-label` names the wrong persona.
4. "New persona" is triplicated in `persona-studio.tsx`, and each copy spreads `initialPersonas[0]`.
5. `typescript.ignoreBuildErrors: true` hides type errors, and there are no lint or test scripts. This conflicts with constitution Principle IX.
6. Hardcoded demo values: "Jamie Davis" and "JD", "All systems in sync", nav count `3`, "With updates" `2`, timestamps `10:42 AM`, "48 chunks · Synced 2 hours ago", the evolution history v1.1–v1.4, and evolution proposal ids `[0,1]` with Nova fixed in the second slot.
7. There is one global `approval` state per chat, and the action text is always “Next chapter: discovery plan”.
8. The editor tone sliders are raw `<input type=range>`, even though `ui/slider` exists. Import persona.json maps only 3 fields.
9. Some indentation is broken: the `ChatView` props block at `persona-studio.tsx` lines 544–551.

## 12. Status vs. the earlier design review of the deployed mockup

The latest commits (`6ff54bd`, `77c824c`) appear to address several earlier findings **in code**. These were not verified against the live deployment, whose deployed commit is unknown.

- Per-persona context, knowledge, memory, and tools: partly addressed. Each comes from the persona's profile, but through `id % 6`.
- Group room accents and next-speaker indicator: addressed (`.persona-message` accent styles, `.room-participants`, "Up next: …" in the autonomous bar). Mode-specific composer placeholders and hints exist.
- Citations open a source panel with a highlighted passage: addressed with synthesized documents.
- Approval cards name the requesting persona, and autonomous runs pause for approval and while the user types: addressed (`runBlocked`, "Paused · Waiting for approval for X").
- Sidebar overflow at 1280×800: CSS fix present (`.sidebar` overflow, scrolling persona list, studio note hidden at `max-height:760px`).
- Editor Memory tab and editable Boundaries: added.
- Soul evolution: "Edit proposal" now edits, but "Roll back" only changes a label and the history is hardcoded.
- Still open: there are no routes or deep links, the transcript is still one canned seed per chat (now with per-persona reply text), and the Persona Studio vs the Vercel project's own name exists at the Vercel project level.

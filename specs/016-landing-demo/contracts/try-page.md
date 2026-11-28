# Contract: /try, the landing entry, and the Settings switch

## /try (public page)

| State                              | What renders                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------- |
| No owner yet, or the switch is off | Heading "The demo isn't available right now", one sentence, and a link to `/`. No chat. |
| The switch is on                   | The sandbox (below)                                                                     |

**The sandbox layout:**

- **Header:** the persona's name and avatar, a **Demo** label, and "Scripted replies and synthetic content. Nothing you type is kept." (US2 scenario 1). A link back to `/`.
- **Starters:** 3–4 suggested questions as buttons. One leads to the tool.
- **Transcript:** the studio's message rendering. Citation chips open a side panel (a dialog at 360 px) with the passage highlighted.
- **Tool card:** names the tool ("Search Microsoft Learn") and its query, with Approve and Decline buttons.
- **Composer:** a text box with an 8,000-character limit and a visible count from 7,000 characters.
- **Limit and busy messages:** inline, with `role="status"`.

**Accessibility:** keyboard operable, focus moves to new replies politely (`aria-live="polite"`), no serious or critical axe violations, and usable at 360 px.

**Proxy:** `/try` is excluded from the sign-in redirect.

## The landing page

- **Hero:** a **Try it** button linking to `/try`, shown only when the switch is on.
- **"See it work" section:** the video, with a poster, a pause/play button, and a text description listing the six moments. It autoplays only without `prefers-reduced-motion`.
- **Deploy section:** shown only when `NEXT_PUBLIC_REPO_URL` is a valid `https://github.com/<owner>/<repo>` address. A Deploy with Vercel button links to `https://vercel.com/new/clone?repository-url=<encoded url>`, with "You'll need a Vercel account and a model provider key." When the value is missing or invalid, there's no repository or deploy link anywhere (#215).

## Settings → "Public demo"

- **The switch:** "Show a Try it demo on the public landing page". Off by default.
- **Help text:** "Anyone can open /try without signing in. It uses scripted replies and synthetic content, never your personas or data. One question looks things up on Microsoft Learn after the visitor approves it. Limits: 20 messages and 5 lookups per visitor an hour; 500 messages and 100 lookups a day in total."
- **Action:** `setDemoEnabled({ enabled: boolean })`, owner only (`withOwner`). It returns `{ demo: boolean }`. Invalid input gives `invalid_input`.

# Contract: pnpm demo:record and the landing video

## The command

```text
pnpm demo:record [--out public/demo]
```

1. Builds and starts the app on a free port with `AI_PROVIDER=mock`, a fresh temporary PGlite, and `DEMO_RECORDING=1`. That flag seeds the synthetic owner, three personas, their documents and a room; the seed is refused unless the database is new and empty.
2. Runs `scripts/record-demo.ts` with `playwright.demo.config.ts`: Chromium, 1280×720, `video: "on"`, a single worker.
3. Walks the six moments of US1, with fixed pauses so the total is 30–45 s:
   1. a cited answer (a seeded persona with documents is already open; no setup is shown);
   2. the cited passage, opened and highlighted;
   3. an honest "my sources don't cover this";
   4. an approval card for a tool call, approved;
   5. a memory proposal after a stated preference;
   6. a room of three personas discussing in turns and ending with a draft outcome.

   This is the order in spec US1 scenario 3 (analyze I1).

4. Writes `demo.webm` and `poster.png` (a screenshot of moment 1) to the output folder, then stops the app and deletes the temporary database.

**Exit codes:** 0 on success; 1 if any step fails, or if the video is longer than 45 s or larger than 4 MB.

**Content:** every name, document, email-like string and URL in the seed is synthetic and labelled as an example (FR-003, C-13). No real keys are used.

## The landing video element

```html
<video
  muted
  loop
  playsinline
  preload="metadata"
  poster="/demo/poster.png"
  aria-describedby="demo-description"
>
  <source src="/demo/demo.webm" type="video/webm" />
</video>
```

- **Playback:** playback starts from script only when `matchMedia("(prefers-reduced-motion: reduce)")` is false (FR-002). A visible button toggles play and pause, with an accessible name.
- **Description:** `#demo-description` lists the six moments in text, so the content is clear without the video, with JavaScript disabled, or in a browser that can't play WebM.

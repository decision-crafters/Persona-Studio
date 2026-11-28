import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

/**
 * `pnpm demo:record [--out public/demo]` (016 T034, FR-004, SC-007; contracts/video.md):
 * records the landing page's demo video on the mock model with synthetic data, then
 * copies it to the output folder as demo.webm (the poster is written during recording).
 * Exits 1 if a step fails, or the video is outside 30–45 s or over 4 MB.
 */
const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const out = outAt >= 0 ? args[outAt + 1] : "public/demo";
const MAX_BYTES = 4 * 1024 * 1024;

const run = spawnSync(
  "pnpm",
  ["exec", "playwright", "test", "-c", "playwright.demo.config.ts"],
  { stdio: "inherit", env: { ...process.env, DEMO_OUT: out } },
);
if (run.status !== 0) {
  console.error("demo:record: the recording failed.");
  process.exit(1);
}

function find(dir: string): string | null {
  if (!existsSync(dir)) return null;
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      const hit = find(p);
      if (hit) return hit;
    } else if (entry === "video.webm" && p.includes("record")) return p;
  }
  return null;
}

const video = find("test-results/demo");
if (!video) {
  console.error("demo:record: no video was written.");
  process.exit(1);
}
const { ms } = JSON.parse(
  readFileSync("test-results/demo-timing.json", "utf8"),
) as {
  ms: number;
};
const bytes = statSync(video).size;
const seconds = Math.round(ms / 1000);
console.log(
  `demo:record: ${seconds} s of moments, ${(bytes / 1024 / 1024).toFixed(2)} MB.`,
);
if (seconds < 30 || seconds > 45) {
  console.error(
    "demo:record: the six moments must take 30–45 s; adjust the pauses.",
  );
  process.exit(1);
}
if (bytes > MAX_BYTES) {
  console.error("demo:record: the video is over 4 MB.");
  process.exit(1);
}
copyFileSync(video, join(out, "demo.webm"));
console.log(
  `demo:record: wrote ${join(out, "demo.webm")} and ${join(out, "poster.png")}.`,
);

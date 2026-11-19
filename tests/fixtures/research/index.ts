import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";

/** 007 T021: synthetic research pages, by URL (all fictional). */
const read = (f: string) =>
  readFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), "utf8");

export const FIXTURE_PAGES: Record<string, string> = {
  [`${FIXTURE_ORIGIN}/lamp-history`]: read("lamp-history.html"),
  [`${FIXTURE_ORIGIN}/keeper-log`]: read("keeper-log.html"),
  [`${FIXTURE_ORIGIN}/unrelated`]: read("unrelated.html"),
  [`${FIXTURE_ORIGIN}/planted`]: read("planted.html"),
};

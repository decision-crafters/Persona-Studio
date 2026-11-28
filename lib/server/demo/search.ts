import { DEMO_DOCUMENTS } from "./content";

/**
 * The demo persona's knowledge (016 research R2): the shipped documents, split into
 * passages by heading when the module loads, and searched in memory by term overlap
 * (BM25-style, stop words removed). No database and no embeddings, so it costs nothing,
 * gives the same answer on every instance, and can't reach owner knowledge (FR-010).
 */
export type DemoPassage = {
  id: string;
  sourceTitle: string;
  /** Heading path, as the studio shows it: "§ Sync and offline use › Working offline". */
  location: string;
  text: string;
};

const MAX_PASSAGE = 1200;

function split(id: string, markdown: string): DemoPassage[] {
  const title = /^# (.+)$/m.exec(markdown)?.[1].trim() ?? id;
  const out: DemoPassage[] = [];
  for (const block of markdown.split(/^## /m).slice(1)) {
    const [heading, ...rest] = block.split("\n");
    const text = rest
      .filter((l) => !l.startsWith(">"))
      .join("\n")
      .trim()
      .slice(0, MAX_PASSAGE);
    if (!text) continue;
    out.push({
      id: `${id}#${out.length + 1}`,
      sourceTitle: title,
      location: `§ ${title} › ${heading.trim()}`,
      text,
    });
  }
  return out;
}

export const DEMO_PASSAGES: DemoPassage[] = DEMO_DOCUMENTS.flatMap((d) =>
  split(d.id, d.markdown),
);

const STOP = new Set(
  "a an and are as at be but by can could did do does doing for from get got had has have how i if in into is it its me my no not of on or our so than that the their them then there these they this to too up us was we what when where which while who why will with would you your yours lanternfly app happen happens".split(
    " ",
  ),
);

/** A light stem, so "notes"/"note" and "working"/"work" match ("notes" doesn't become "not"). */
function stem(w: string): string {
  if (w.length > 5) w = w.replace(/(ing|ed)$/, "");
  if (/(ss|us|is)$/.test(w)) return w;
  if (/(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3) w = w.replace(/s$/, "");
  // "share"/"sharing"/"shared" → "shar"; short words like "note" keep their "e".
  return w.length > 4 ? w.replace(/e$/, "") : w;
}

/** Lower-case word stems, without stop words. */
export function terms(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((w) => !STOP.has(w))
    .map(stem)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

type Indexed = { passage: DemoPassage; tf: Map<string, number>; len: number };
const INDEX: Indexed[] = DEMO_PASSAGES.map((passage) => {
  // The passage's own heading and text; the document title would make its words look common.
  const heading = passage.location.split(" › ").at(-1) ?? "";
  const words = terms(`${heading} ${passage.text}`);
  const tf = new Map<string, number>();
  for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1);
  return { passage, tf, len: words.length };
});
const AVG_LEN = INDEX.reduce((n, i) => n + i.len, 0) / INDEX.length;
const DF = new Map<string, number>();
for (const i of INDEX)
  for (const w of i.tf.keys()) DF.set(w, (DF.get(w) ?? 0) + 1);

function idf(w: string) {
  const df = DF.get(w) ?? 0;
  return Math.log(1 + (INDEX.length - df + 0.5) / (df + 0.5));
}

/** Below this, a match is too weak to cite (one shared common word isn't enough). */
const THRESHOLD = 2.5;

/** Each passage's score for a query (for tuning and tests). */
export function scoreDemo(
  query: string,
): { location: string; score: number }[] {
  const q = [...new Set(terms(query))];
  return rank(q).map((s) => ({ location: s.passage.location, score: s.score }));
}

function rank(q: string[]) {
  const k1 = 1.2;
  const b = 0.75;
  return INDEX.map((i) => {
    let score = 0;
    for (const w of q) {
      const f = i.tf.get(w) ?? 0;
      if (!f) continue;
      score +=
        (idf(w) * f * (k1 + 1)) / (f + k1 * (1 - b + (b * i.len) / AVG_LEN));
    }
    return { passage: i.passage, score };
  }).sort((a, b2) => b2.score - a.score);
}

export function searchDemo(query: string, limit = 3): DemoPassage[] {
  const q = [...new Set(terms(query))];
  if (!q.length) return [];
  const scored = rank(q).filter((s) => s.score >= THRESHOLD);
  if (!scored.length) return [];
  const best = scored[0].score;
  return scored
    .filter((s) => s.score >= best * 0.6)
    .slice(0, limit)
    .map((s) => s.passage);
}

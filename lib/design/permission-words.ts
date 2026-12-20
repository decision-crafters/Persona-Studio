/**
 * Replaced tool-permission words must not appear as user-facing text in app/
 * or components/. Comments, stored enum values, and tests are out of scope.
 */

const REPLACED = [
  "Needs approval",
  "Ask every time",
  "Read-only auto",
  "No card needed",
  "Read tools without a card",
] as const;

export type PermissionWordHit = {
  file: string;
  line: number;
  word: string;
};

function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

/** User-facing snippets: JSX text, quoted strings, and template literals. */
function snippets(text: string): { value: string; index: number }[] {
  const out: { value: string; index: number }[] = [];
  const patterns = [
    />([^<>{}]+)</g,
    /"([^"\\]|\\.)*"/g,
    /'([^'\\]|\\.)*'/g,
    /`([^`\\]|\\.)*`/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const raw = match[0];
      const value = raw.startsWith(">") ? raw.slice(1, -1) : raw.slice(1, -1);
      out.push({ value, index: match.index ?? 0 });
    }
  }
  return out;
}

export function findReplacedPermissionWords(
  file: string,
  text: string,
): PermissionWordHit[] {
  const cleaned = stripComments(text);
  const hits: PermissionWordHit[] = [];
  for (const snippet of snippets(cleaned)) {
    const value = snippet.value.replace(/\s+/g, " ").trim();
    if (!value) continue;
    for (const word of REPLACED) {
      if (value.includes(word))
        hits.push({ file, line: lineOf(cleaned, snippet.index), word });
    }
    if (value === "Card")
      hits.push({ file, line: lineOf(cleaned, snippet.index), word: "Card" });
    // Schedule on/off is not a tool permission. Tool "Disabled" is replaced by Off.
    if (value === "Disabled" && file !== "components/schedules-panel.tsx")
      hits.push({
        file,
        line: lineOf(cleaned, snippet.index),
        word: "Disabled",
      });
  }
  return hits;
}

/**
 * Some models (e.g. gpt-oss) emit citation markers with full-width brackets and a
 * dagger suffix: `【1】`, `【1†L1-L3】`, `【1,2】`, `［2］`. Rewrite them to the canonical
 * ASCII form (`[1]`, `[1, 2]`) so the parser and the renderer see one syntax.
 */
const LOOSE_MARKER =
  /[[【［]\s*((?:T?\d{1,3})(?:\s*[,，、]\s*T?\d{1,3})*)\s*(?:†[^\]】］\n]*)?[\]】］]/g;

export function normalizeMarkers(text: string): string {
  return text.replace(
    LOOSE_MARKER,
    (_m, group: string) => `[${group.split(/\s*[,，、]\s*/).join(", ")}]`,
  );
}

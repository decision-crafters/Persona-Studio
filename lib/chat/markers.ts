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

/**
 * The text with every citation marker removed (021 D7): a member never sees another
 * member's markers, so quoting it can't cite the quoter's own sources. Uses the reader's
 * pattern. Removing one can join up another (`[[1]1]`), so it repeats; text nested past
 * the limit is hostile and loses its opening brackets, which leaves no marker.
 */
export function stripMarkers(text: string): string {
  let out = text;
  for (let pass = 0; pass < 8; pass++) {
    const next = out.replace(LOOSE_MARKER, "");
    if (next === out) return out;
    out = next;
  }
  return out.replace(/[[【［]/g, "");
}

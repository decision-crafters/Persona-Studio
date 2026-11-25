/**
 * #221: a provider without structured outputs can't be held to the draft's schema, so the
 * model replies in plain text. This finds the JSON object in that reply: the whole reply,
 * a fenced ```json block, or the outermost {…}. Returns null when there is none; the caller
 * still checks the result against the schema.
 */
export function recoverJsonObject(text: string | undefined): unknown {
  if (!text) return null;
  const candidates: string[] = [text.trim()];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));
  for (const c of candidates) {
    try {
      const value: unknown = JSON.parse(c);
      if (value && typeof value === "object" && !Array.isArray(value))
        return value;
    } catch {
      // Not JSON; try the next candidate.
    }
  }
  return null;
}

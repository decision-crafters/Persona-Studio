/** A short last-message line for a room card. */
export function roomMessagePreview(parts: unknown[] | undefined): string {
  if (!parts?.length) return "";
  const text = parts
    .map((part) => {
      if (!part || typeof part !== "object") return "";
      const type = (part as { type?: unknown }).type;
      const value = (part as { text?: unknown }).text;
      return type === "text" && typeof value === "string" ? value : "";
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  return text.length > 120 ? `${text.slice(0, 117).trim()}…` : text;
}

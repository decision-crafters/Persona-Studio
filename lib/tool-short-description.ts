/**
 * A short owner-facing line from a server's tool description. The full server text
 * stays behind Show more (issue #167).
 */
const MAX = 140;

export function shortToolDescription(description: string): {
  short: string;
  more: boolean;
} {
  const text = description.replace(/\s+/g, " ").trim();
  if (!text) return { short: "No description from this server.", more: false };
  if (text.length <= MAX) return { short: text, more: false };
  const cut = text.slice(0, MAX);
  const at = Math.max(cut.lastIndexOf(" "), 80);
  return { short: `${cut.slice(0, at).trim()}…`, more: true };
}

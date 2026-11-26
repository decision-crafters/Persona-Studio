/**
 * A readable name for an MCP tool (015 US4, #193): `web_search` → "Web search",
 * `fetchPage` → "Fetch page". The tool's own name still drives every call and grant.
 */
export function toolDisplayName(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_\-./]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
  if (!words.length) return name || "Tool";
  const text = words.join(" ");
  return text[0].toUpperCase() + text.slice(1);
}

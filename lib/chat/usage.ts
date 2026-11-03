import type { PersonaMessageMetadata } from "./types";

export type UsageMetadata = NonNullable<PersonaMessageMetadata["usage"]>;

/**
 * Maps the AI SDK's usage to message metadata. Returns undefined when the provider
 * reported no counts, so the metadata carries no empty `usage` object.
 */
export function toUsageMetadata(
  usage:
    { inputTokens?: number | null; outputTokens?: number | null } | undefined,
): UsageMetadata | undefined {
  if (!usage) return undefined;
  const out: UsageMetadata = {};
  if (typeof usage.inputTokens === "number")
    out.inputTokens = usage.inputTokens;
  if (typeof usage.outputTokens === "number")
    out.outputTokens = usage.outputTokens;
  return Object.keys(out).length ? out : undefined;
}

const count = (n: number) => n.toLocaleString("en-US");

/** "1,234 in · 20 out tokens", or null when there is nothing to show. */
export function formatUsage(usage: UsageMetadata | undefined): string | null {
  const parts: string[] = [];
  let last = 0;
  if (typeof usage?.inputTokens === "number") {
    parts.push(`${count(usage.inputTokens)} in`);
    last = usage.inputTokens;
  }
  if (typeof usage?.outputTokens === "number") {
    parts.push(`${count(usage.outputTokens)} out`);
    last = usage.outputTokens;
  }
  if (!parts.length) return null;
  return `${parts.join(" · ")} ${parts.length === 1 && last === 1 ? "token" : "tokens"}`;
}

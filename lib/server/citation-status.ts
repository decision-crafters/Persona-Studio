import type { CitationStatus } from "@/lib/chat/types";

/**
 * What a citation says about its source now (001 FR-013). Only a passage has a knowledge
 * source that can change or go. A tool result is the text the tool returned, kept with the
 * citation, so it is always current: it was said to be removed, beside sound evidence.
 */
export function citationStatus(input: {
  kind: "passage" | "tool_result";
  sourceVersion: number | null;
  source: { status: string; version: number } | null;
}): CitationStatus {
  const { kind, sourceVersion, source } = input;
  if (kind === "tool_result") return "current";
  if (!source || source.status === "deleted") return "removed";
  if (sourceVersion != null && source.version !== sourceVersion)
    return "changed";
  return "current";
}

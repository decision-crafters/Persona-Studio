import type { CitationStatus } from "@/lib/chat/types";

type CitationSource = {
  kind: "passage" | "tool_result";
  /** `web` is a page a research brief quoted; a knowledge URL is `url`. */
  sourceKind?: string;
  sourceVersion: number | null;
  source: { status: string; version: number } | null;
};

/**
 * What a citation says about its source now (001 FR-013). Only a passage has a knowledge
 * source that can change or go. A tool result is the text the tool returned, kept with the
 * citation, so it is always current: it was said to be removed, beside sound evidence.
 */
export function citationStatus(
  input: CitationSource & { sourceKind?: undefined },
): CitationStatus;
export function citationStatus(
  input: CitationSource,
): CitationStatus | "captured";
export function citationStatus(
  input: CitationSource,
): CitationStatus | "captured" {
  const { kind, sourceVersion, source } = input;
  if (kind === "tool_result") return "current";
  // Never in the persona's knowledge, so not removed from it; the page may have changed.
  if (input.sourceKind === "web") return "captured";
  if (!source || source.status === "deleted") return "removed";
  if (sourceVersion != null && source.version !== sourceVersion)
    return "changed";
  return "current";
}

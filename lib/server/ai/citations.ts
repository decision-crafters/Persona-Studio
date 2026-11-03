import { normalizeMarkers } from "@/lib/chat/markers";
import type { CitationPartData } from "@/lib/chat/types";

/**
 * Citation markers (research R7): `[n]` cites passage n, `[Tn]` cites tool result n.
 * `[1, 3]` and `[1][3]` are both accepted. Anything else in brackets is ignored as prose.
 */
const MARKER_GROUP = /\[((?:T?\d{1,3})(?:\s*,\s*T?\d{1,3})*)\]/g;

/** Unique marker labels in order of first appearance. */
export function extractMarkers(text: string): string[] {
  const seen = new Set<string>();
  for (const m of normalizeMarkers(text).matchAll(MARKER_GROUP))
    for (const label of m[1].split(/\s*,\s*/)) seen.add(label);
  return [...seen];
}

/**
 * Incremental parser for streamed text: markers split across deltas ("[" + "1]")
 * are reported once they complete.
 */
export function createMarkerStreamParser() {
  let buffer = "";
  const seen = new Set<string>();
  return {
    push(delta: string): string[] {
      buffer += delta;
      const found: string[] = [];
      for (const label of extractMarkers(buffer))
        if (!seen.has(label)) {
          seen.add(label);
          found.push(label);
        }
      // Keep only a possible unfinished marker tail.
      const open = Math.max(
        buffer.lastIndexOf("["),
        buffer.lastIndexOf("【"),
        buffer.lastIndexOf("［"),
      );
      buffer =
        open >= 0 && !/[\]】］]/.test(buffer.slice(open))
          ? buffer.slice(open)
          : "";
      return found;
    },
    markers: () => [...seen],
  };
}

export type RetrievedPassage = {
  n: number;
  chunkId: string;
  sourceId: string;
  sourceVersion: number;
  sourceTitle: string;
  sourceKind: CitationPartData["sourceKind"];
  location: string;
  text: string;
  contextBefore?: string;
  contextAfter?: string;
};

export type CitationSnapshot = CitationPartData & {
  chunkId?: string;
  sourceVersion?: number;
};

/** A tool result that ran in this reply and can be cited as `[Tn]` (FR-024). */
export type ToolResultForCitation = {
  label: string; // 'T1', 'T2', …
  toolCallId: string; // tool_calls row id
  sourceTitle: string; // 'lookup_note · Fake notes'
  text: string; // the result text the model saw
};

export function buildCitations(
  text: string,
  passages: RetrievedPassage[],
  makeId: () => string = () => crypto.randomUUID(),
  toolResults: ToolResultForCitation[] = [],
): {
  citations: CitationSnapshot[];
  invalidMarkers: string[];
  grounded: boolean;
} {
  const byN = new Map(passages.map((p) => [String(p.n), p]));
  const byLabel = new Map(toolResults.map((t) => [t.label, t]));
  const citations: CitationSnapshot[] = [];
  const invalidMarkers: string[] = [];
  for (const label of extractMarkers(text)) {
    const t = byLabel.get(label);
    if (t) {
      citations.push({
        citationId: makeId(),
        n: label,
        kind: "tool_result",
        sourceTitle: t.sourceTitle,
        sourceKind: "tool",
        location: "Tool result",
        passage: t.text.slice(0, 1200),
        toolCallId: t.toolCallId,
        status: "current",
      });
      continue;
    }
    const p = byN.get(label);
    if (!p) {
      invalidMarkers.push(label);
      continue;
    }
    citations.push({
      citationId: makeId(),
      n: label,
      kind: "passage",
      sourceId: p.sourceId,
      sourceVersion: p.sourceVersion,
      chunkId: p.chunkId,
      sourceTitle: p.sourceTitle,
      sourceKind: p.sourceKind,
      location: p.location,
      passage: p.text,
      contextBefore: p.contextBefore?.slice(-600),
      contextAfter: p.contextAfter?.slice(0, 600),
      status: "current",
    });
  }
  return { citations, invalidMarkers, grounded: citations.length > 0 };
}

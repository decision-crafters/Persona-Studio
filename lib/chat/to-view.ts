import { normalizeMarkers } from "./markers";
import { toolCallViewId } from "./tool-view";
import type { CitationPartData, Message, MessagePart } from "../types";
import type { PersonaMessageMetadata, PersonaUIMessage } from "./types";

/** Maps a PersonaUIMessage to the view model the transcript renders. */
export function toViewMessage(
  m: PersonaUIMessage,
  fallbackCreatedAt?: string,
  conversationId?: string,
): Message {
  const metadata: PersonaMessageMetadata = {
    grounded: false,
    invalidMarkers: [],
    model: "",
    status: "complete",
    createdAt: fallbackCreatedAt ?? new Date(0).toISOString(),
    ...(m.metadata ?? {}),
  };
  const parts: MessagePart[] = [];
  for (const p of m.parts) {
    if (p.type === "text") {
      const last = parts.at(-1);
      if (last?.type === "text") last.text += p.text;
      else parts.push({ type: "text", text: p.text });
    } else if (p.type === "data-citation")
      parts.push({ type: "data-citation", data: p.data });
    else if (p.type === "data-retrieval")
      parts.push({ type: "data-retrieval", data: p.data });
    else if (p.type === "dynamic-tool" && conversationId)
      parts.push({
        type: "tool-call",
        toolCallId: toolCallViewId(conversationId, p.toolCallId),
      });
    else if (p.type === "data-memory-proposal")
      parts.push({ type: "data-memory-proposal", data: p.data });
    else if (p.type === "data-schedule-proposal")
      parts.push({ type: "data-schedule-proposal", data: p.data });
    else if (p.type === "data-drive-document-proposal")
      parts.push({ type: "data-drive-document-proposal", data: p.data });
    else if (p.type === "data-artifact-proposal")
      parts.push({ type: "data-artifact-proposal", data: p.data });
    else if (p.type === "data-tool-source-error")
      parts.push({ type: "data-tool-source-error", data: p.data });
    else if (p.type === "source-document")
      parts.push({
        type: "source-document",
        sourceId: p.sourceId,
        title: p.title,
      });
  }
  return { id: m.id, role: m.role, metadata, parts };
}

/**
 * What the browser sends for a new message. It carries the time it was sent, so the
 * transcript shows that time until a reload brings the server's own, instead of
 * "now" each time the list changes (an approval answer used to move it). The server
 * ignores client metadata and stores its own time.
 */
export function newUserMessage(
  text: string,
  now: string,
): { text: string; metadata: PersonaMessageMetadata } {
  return {
    text,
    metadata: {
      grounded: false,
      invalidMarkers: [],
      model: "",
      status: "complete",
      createdAt: now,
    },
  };
}

const MARKER = /\[((?:T?\d{1,3})(?:\s*,\s*T?\d{1,3})*)\]/g;

/** Splits text into prose and citation-marker segments (unknown labels stay as text). */
export function splitMarkers(
  text: string,
  known: Set<string>,
): ({ kind: "text"; text: string } | { kind: "marker"; label: string })[] {
  const out: (
    { kind: "text"; text: string } | { kind: "marker"; label: string }
  )[] = [];
  text = normalizeMarkers(text);
  let last = 0;
  for (const m of text.matchAll(MARKER)) {
    const labels = m[1].split(/\s*,\s*/);
    if (!labels.some((l) => known.has(l))) continue;
    if (m.index > last)
      out.push({ kind: "text", text: text.slice(last, m.index) });
    for (const l of labels)
      out.push(
        known.has(l)
          ? { kind: "marker", label: l }
          : { kind: "text", text: `[${l}]` },
      );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return collapseRepeatedMarkers(out);
}

/**
 * A marker repeated with only whitespace between (`[T1][T1]`, `[T1] [T1]`, `[1, 1]`) is
 * shown once, so one source never renders as two identical chips (012 live check). The
 * same marker in separate places stays.
 */
function collapseRepeatedMarkers(
  segments: ReturnType<typeof splitMarkers>,
): ReturnType<typeof splitMarkers> {
  const out: ReturnType<typeof splitMarkers> = [];
  for (const s of segments) {
    if (s.kind === "marker") {
      let i = out.length - 1;
      while (
        i >= 0 &&
        out[i].kind === "text" &&
        !(out[i] as { text: string }).text.trim()
      )
        i--;
      const prev = out[i];
      if (prev?.kind === "marker" && prev.label === s.label) {
        out.length = i + 1; // drop the whitespace between the repeats
        continue;
      }
    }
    out.push(s);
  }
  return out;
}

function isCitationPart(p: {
  type: string;
}): p is { type: "data-citation"; data: CitationPartData } {
  return p.type === "data-citation";
}

/** The citations a message carries, once each (by id, then by label), in order. */
export function uniqueCitations(
  parts: readonly { type: string }[],
): CitationPartData[] {
  const ids = new Set<string>();
  const labels = new Set<string>();
  const out: CitationPartData[] = [];
  for (const p of parts) {
    if (!isCitationPart(p)) continue;
    const data = p.data;
    if (ids.has(data.citationId) || labels.has(data.n)) continue;
    ids.add(data.citationId);
    labels.add(data.n);
    out.push(data);
  }
  return out;
}

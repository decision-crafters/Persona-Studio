"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { CitationDTO } from "@/lib/types";

/**
 * "View whole document" (T061, FR-011): loads the extracted-text snapshot of the cited
 * source version and scrolls to the highlighted passage. Works after the source is removed.
 */
export function WholeDocument({ citation }: { citation: CitationDTO }) {
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const markRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (text) markRef.current?.scrollIntoView({ block: "center" });
  }, [text]);
  if (
    !citation.sourceId ||
    !citation.sourceVersion ||
    citation.kind !== "passage"
  )
    return null;
  async function load() {
    setState("loading");
    const res = await fetch(
      `/api/knowledge/sources/${citation.sourceId}/versions/${citation.sourceVersion}/snapshot?citationId=${encodeURIComponent(citation.citationId)}`,
    );
    if (!res.ok) return setState("error");
    setText(await res.text());
    setState("idle");
  }
  if (text === null)
    return (
      <div>
        <Button
          variant="outline"
          size="sm"
          onClick={load}
          disabled={state === "loading"}
        >
          {state === "loading" ? "Loading document…" : "View whole document"}
        </Button>
        {state === "error" && (
          <p role="alert">The document snapshot is not available.</p>
        )}
      </div>
    );
  const at = text.indexOf(citation.passage);
  return (
    <section aria-label={`Whole document: ${citation.sourceTitle}`}>
      <Button variant="ghost" size="sm" onClick={() => setText(null)}>
        Hide whole document
      </Button>
      <pre
        className="source-snapshot whitespace-pre-wrap"
        style={{ maxHeight: "50vh", overflow: "auto" }}
      >
        {at < 0 ? (
          text
        ) : (
          <>
            {text.slice(0, at)}
            <mark ref={markRef}>{citation.passage}</mark>
            {text.slice(at + citation.passage.length)}
          </>
        )}
      </pre>
    </section>
  );
}

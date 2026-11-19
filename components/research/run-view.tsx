"use client";
import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ReplyMarkdown } from "@/components/chat/reply-markdown";
import { stopResearchRun } from "@/lib/server/actions/research";
import type {
  ResearchCitationView,
  ResearchRunView,
  ResearchStepView,
} from "@/lib/server/runs/research/view";

/**
 * A research run (007 US1, T038–T040). The page renders the run from Postgres and, while
 * it is active, refreshes every 2 s (research R5 as amended in PR4: polling instead of a
 * stream). Steps are a polite live region; the brief's citation chips open the verified
 * quote with its context and a link to the page.
 */
const ACTIVE = new Set(["queued", "running"]);
const STATUS: Record<ResearchRunView["status"], string> = {
  queued: "Starting",
  running: "Researching",
  complete: "Complete",
  stopped: "Stopped",
  failed: "Failed",
};

function stepText(s: ResearchStepView): string {
  switch (s.kind) {
    case "search":
      return `Searched for "${s.query}" (${s.resultCount} results)`;
    case "read":
      return `Read ${s.title}`;
    case "note":
      return `Noted: "${s.quote}"`;
    case "skip":
      return `Skipped${s.url ? ` ${s.url}` : ""}: ${s.reason}`;
    case "limit":
      return `Reached the ${s.which === "pages" ? "page" : "search"} limit`;
    case "stop":
      return "Stopped by you";
    default:
      return `Error: ${s.message}`;
  }
}

export function ResearchRunViewer({
  run,
  personaName,
}: {
  run: ResearchRunView;
  personaName: string;
}) {
  const id = useId();
  const router = useRouter();
  const active = ACTIVE.has(run.status);
  const [open, setOpen] = useState<ResearchCitationView | null>(null);
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(t);
  }, [active, router]);

  const byLabel = useMemo(
    () => new Map((run.brief?.citations ?? []).map((c) => [c.n, c])),
    [run.brief],
  );
  const known = useMemo(() => new Set(byLabel.keys()), [byLabel]);

  return (
    <div className="flex flex-col gap-4">
      <section className="editor-surface" aria-labelledby={`${id}-q`}>
        <p>
          <Link href={`/personas/${run.personaId}/research`}>New research</Link>
        </p>
        <h1 id={`${id}-q`}>{run.question}</h1>
        <p>
          <Badge
            variant={run.status === "failed" ? "destructive" : "secondary"}
          >
            {STATUS[run.status]}
          </Badge>{" "}
          {personaName}
          {run.searchTool &&
            ` · ${run.searchTool.toolName} (${run.searchTool.sourceName})`}
          {` · searches ${run.limits.searchesUsed} of ${run.limits.maxSearches} · pages ${run.limits.pagesUsed} of ${run.limits.maxPages}`}
        </p>
        {run.error && <p role="alert">{run.error}</p>}
        {active && (
          <Button
            type="button"
            variant="outline"
            disabled={stopping || run.stopRequested}
            onClick={async () => {
              setStopping(true);
              await stopResearchRun({ runId: run.id });
              router.refresh();
            }}
          >
            {run.stopRequested || stopping ? "Stopping…" : "Stop"}
          </Button>
        )}
      </section>

      <section className="editor-surface" aria-labelledby={`${id}-steps`}>
        <h2 id={`${id}-steps`}>Steps</h2>
        <ol aria-live="polite" aria-label="Research steps">
          {run.steps.map((s) => (
            <li key={s.seq}>{stepText(s)}</li>
          ))}
          {!run.steps.length && <li>{active ? "Starting…" : "No steps."}</li>}
        </ol>
      </section>

      {run.brief && (
        <section className="editor-surface" aria-labelledby={`${id}-brief`}>
          <h2 id={`${id}-brief`}>Brief</h2>
          {run.brief.incomplete && (
            <p role="note">
              This brief is incomplete: the run stopped or hit a limit before it
              finished.
            </p>
          )}
          <ReplyMarkdown
            text={run.brief.text}
            known={known}
            renderChip={(label) => {
              const c = byLabel.get(label);
              return c ? (
                <span className="citation" key={`chip-${label}`}>
                  <button
                    type="button"
                    className="citation-chip"
                    aria-label={`Citation ${c.n}: ${c.sourceTitle}`}
                    onClick={() => setOpen(c)}
                  >
                    [{c.n}]
                  </button>
                </span>
              ) : (
                `[${label}]`
              );
            }}
          />
        </section>
      )}

      {open && (
        <aside
          className="editor-surface"
          role="region"
          aria-label={`Source passage ${open.n}`}
        >
          <h2>{open.sourceTitle}</h2>
          <p>
            <a href={open.url} target="_blank" rel="noopener noreferrer">
              Open the page
            </a>
          </p>
          <blockquote>
            {open.contextBefore && <span>…{open.contextBefore}</span>}
            <mark>{open.passage}</mark>
            {open.contextAfter && <span>{open.contextAfter}…</span>}
          </blockquote>
          <Button type="button" variant="outline" onClick={() => setOpen(null)}>
            Close
          </Button>
        </aside>
      )}
    </div>
  );
}

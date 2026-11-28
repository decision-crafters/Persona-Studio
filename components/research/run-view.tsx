"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ReplyMarkdown } from "@/components/chat/reply-markdown";
import { SourceProposals } from "./source-proposals";
import { SaveToDriveDialog } from "@/components/drive/save-to-drive-dialog";
import { stopResearchRun } from "@/lib/server/actions/research";
import { saveResearchBriefAsArtifactAction } from "@/lib/server/actions/artifacts";
import type {
  ResearchCitationView,
  ResearchRunView,
  ResearchStepView,
} from "@/lib/server/runs/research/view";
import { plural } from "@/lib/plural";

/**
 * A research run (007 US1, T038–T040). The page renders the run from Postgres and, while
 * it is active, refreshes every 2 s (research R5 as amended in PR4: polling instead of a
 * stream). Steps are a polite live region; the brief's citation chips open the verified
 * quote with its context and a link to the page.
 */
const ACTIVE = new Set(["queued", "running"]);
/** Matches HARD_STOP_AFTER_MS on the server (research R9). */
const HARD_STOP_MS = 60_000;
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
      return `Searched for "${s.query}" (${plural(s.resultCount, "result")})`;
    case "read":
      return s.viaTool
        ? `Read ${s.title} (via ${s.viaTool})`
        : `Read ${s.title}`;
    case "note":
      return `Noted: "${s.quote}"`;
    case "skip":
      // A skip without an address is a note the run didn't keep (its quote didn't check out).
      return s.url
        ? `Skipped ${s.url}: ${s.reason}`
        : `Didn't keep a note: ${s.reason}`;
    case "limit":
      return `Reached the ${s.which === "pages" ? "page" : "search"} limit`;
    case "stop":
      return "Stopped by you";
    case "finder":
      return s.reason
        ? `No suggested pages: ${s.reason}`
        : `${s.toolName} suggested ${plural(s.urlCount, "page")}`;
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
  // The chip that opened the passage, so Close can return focus to it.
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLElement>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!open) return;
    // The whole panel (quote and Close), not just its heading at the bottom edge.
    panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    panelHeading.current?.focus({ preventScroll: true });
  }, [open]);
  const [stopping, setStopping] = useState(false);
  const [savingToDrive, setSavingToDrive] = useState(false);
  const [artifactId, setArtifactId] = useState<string | null>(run.artifactId);
  const [savingArtifact, setSavingArtifact] = useState(false);
  const [artifactError, setArtifactError] = useState("");

  async function saveBrief() {
    setSavingArtifact(true);
    setArtifactError("");
    const result = await saveResearchBriefAsArtifactAction({ runId: run.id });
    setSavingArtifact(false);
    if (!result.ok) {
      setArtifactError(result.error.message);
      return;
    }
    setArtifactId(result.data.artifactId);
  }

  // Research R9: a run still going a minute after Stop is cancelled. The server does it
  // on a Stop sent 60 s or more after the first, so the page sends that one itself.
  useEffect(() => {
    if (!active || !run.stopRequestedAt) return;
    const due =
      new Date(run.stopRequestedAt).getTime() +
      HARD_STOP_MS +
      1000 -
      Date.now();
    const t = setTimeout(
      () => {
        void stopResearchRun({ runId: run.id }).then(() => router.refresh());
      },
      Math.max(0, due),
    );
    return () => clearTimeout(t);
  }, [active, run.id, run.stopRequestedAt, router]);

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
        <p className="text-sm">
          <Link
            href={`/personas/${run.personaId}/research`}
            className="font-medium text-foreground underline underline-offset-4"
          >
            New research
          </Link>
        </p>
        <h1 id={`${id}-q`} className="text-xl font-semibold text-foreground">
          {run.question}
        </h1>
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
        {active && run.stopRequested && (
          <p className="text-sm text-foreground">
            The run stops after its current step. If it is still going after a
            minute, it is cancelled.
          </p>
        )}
      </section>

      <section className="editor-surface" aria-labelledby={`${id}-steps`}>
        <h2
          id={`${id}-steps`}
          className="text-lg font-semibold text-foreground"
        >
          Steps
        </h2>
        <ol
          aria-live="polite"
          aria-label="Research steps"
          className="flex list-decimal flex-col gap-1 pl-5 text-sm text-foreground"
        >
          {run.steps.map((s) => (
            <li key={s.seq}>{stepText(s)}</li>
          ))}
          {!run.steps.length && <li>{active ? "Starting…" : "No steps."}</li>}
        </ol>
      </section>

      {run.brief && (
        <section className="editor-surface" aria-labelledby={`${id}-brief`}>
          <h2
            id={`${id}-brief`}
            className="text-lg font-semibold text-foreground"
          >
            Brief
          </h2>
          {run.brief.incompleteReason && (
            <p role="note">{run.brief.incompleteReason}</p>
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
                    onClick={(e) => {
                      opener.current = e.currentTarget;
                      setOpen(c);
                    }}
                  >
                    [{c.n}]
                  </button>
                </span>
              ) : (
                `[${label}]`
              );
            }}
          />
          <p className="flex flex-wrap items-center gap-2">
            {artifactId ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => router.push(`/artifacts/${artifactId}`)}
              >
                Open in Artifacts
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={savingArtifact}
                onClick={() => void saveBrief()}
              >
                {savingArtifact ? "Saving…" : "Save to Artifacts"}
              </Button>
            )}
            {run.brief.grounded && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSavingToDrive(true)}
              >
                Save to Drive
              </Button>
            )}
          </p>
          {artifactError ? <p role="alert">{artifactError}</p> : null}
          {savingToDrive && (
            <SaveToDriveDialog
              personaId={run.personaId}
              origin={{ kind: "brief", runId: run.id }}
              onOpenChange={setSavingToDrive}
            />
          )}
        </section>
      )}

      <SourceProposals
        proposals={run.proposals}
        personaName={personaName}
        approvalsEnabled={run.approvalsEnabled}
      />

      {open && (
        <aside
          ref={panel}
          className="editor-surface"
          role="region"
          aria-label={`Source passage ${open.n}`}
        >
          <h2
            ref={panelHeading}
            tabIndex={-1}
            className="text-lg font-semibold text-foreground outline-none"
          >
            {open.sourceTitle}
          </h2>
          <p className="text-sm">
            <a
              href={open.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Open the page
            </a>
          </p>
          <blockquote className="text-sm text-foreground">
            {open.contextBefore && <span>…{open.contextBefore}</span>}
            <mark>{open.passage}</mark>
            {open.contextAfter && <span>{open.contextAfter}…</span>}
          </blockquote>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setOpen(null);
              opener.current?.focus();
            }}
          >
            Close
          </Button>
        </aside>
      )}
    </div>
  );
}

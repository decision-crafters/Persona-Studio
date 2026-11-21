"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteResearchRun } from "@/lib/server/actions/research";
import type { ResearchRunSummary } from "@/lib/server/runs/research/history";

/**
 * A persona's research runs, newest first (007 US3, T049): question, date, status and
 * source count. A finished run can be deleted after a confirmation; sources already added
 * to knowledge stay.
 */
const STATUS: Record<ResearchRunSummary["status"], string> = {
  queued: "Starting",
  running: "Researching",
  complete: "Complete",
  stopped: "Stopped",
  failed: "Failed",
};

// The same text on the server and in the browser (no time-zone hydration mismatch).
const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

export function ResearchList({
  personaId,
  runs,
}: {
  personaId: string;
  runs: ResearchRunSummary[];
}) {
  const id = useId();
  const router = useRouter();
  const [deleting, setDeleting] = useState<ResearchRunSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <section className="editor-surface" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-lg font-semibold text-foreground">
        Past research
      </h2>
      {runs.length ? (
        <ul className="flex flex-col gap-3" aria-label="Research runs">
          {runs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <Link
                href={`/personas/${personaId}/research/${r.id}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                {r.question}
              </Link>
              <Badge
                variant={r.status === "failed" ? "destructive" : "secondary"}
              >
                {STATUS[r.status]}
              </Badge>
              <span className="text-sm text-foreground">
                {when(r.createdAt)} ·{" "}
                {r.sourceCount === 1 ? "1 source" : `${r.sourceCount} sources`}
              </span>
              {r.status !== "queued" && r.status !== "running" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  aria-label={`Delete: ${r.question}`}
                  onClick={() => setDeleting(r)}
                >
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-foreground">No research yet.</p>
      )}
      <p role="status" aria-live="polite" className="text-sm text-foreground">
        {notice}
      </p>

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent>
          <DialogTitle>Delete this research run?</DialogTitle>
          <DialogDescription>
            &ldquo;{deleting?.question}&rdquo;, its steps, saved pages and brief
            are deleted. Sources you added to knowledge stay. This can&apos;t be
            undone.
          </DialogDescription>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                const r = deleting;
                if (!r) return;
                setBusy(true);
                try {
                  const out = await deleteResearchRun({
                    runId: r.id,
                    confirm: true,
                  });
                  setNotice(
                    out.ok ? "Research run deleted." : out.error.message,
                  );
                  setDeleting(null);
                  router.refresh();
                } catch {
                  setNotice("Something went wrong. Try again.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

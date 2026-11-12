"use client";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  runForConversation,
  updateRunNote,
} from "@/lib/server/actions/schedules";
import type { RunDTO } from "@/lib/server/schedules/service";
import { reasonSentence, STATUS_LABEL } from "@/lib/schedules/reasons";

/**
 * The banner above a scheduled run's conversation (012 US2, US8; T056, T083;
 * contracts/runs-inbox.md): which schedule and run this is, its status (a polite live
 * region), the approval deadline while it waits, the reason when it didn't complete, the
 * run's summary, and its note for the next run, editable until that run starts.
 * `refreshKey` changes when the chat settles, so a decision made here shows at once.
 */
type View = { run: RunDTO; maxRuns: number | null; noteEditable: boolean };

const localTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export function RunBanner({
  conversationId,
  refreshKey,
}: {
  conversationId: string;
  refreshKey: string;
}) {
  const id = useId();
  const [view, setView] = useState<View | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let live = true;
    void runForConversation({ conversationId }).then((r) => {
      if (!live || !r.ok) return;
      setView(r.data);
      setNote(r.data?.run.nextNote ?? "");
    });
    return () => {
      live = false;
    };
  }, [conversationId, refreshKey]);

  if (!view) return null;
  const { run, maxRuns, noteEditable } = view;
  const reason = reasonSentence(run.reason, run.reasonDetail);

  async function save() {
    setSaving(true);
    setMessage("");
    const r = await updateRunNote({
      runId: run.id,
      nextNote: note.trim() ? note : null,
    });
    setSaving(false);
    if (r.ok) {
      setView((v) => (v ? { ...v, run: r.data } : v));
      setMessage("Note saved.");
    } else setMessage(r.error.message);
  }

  return (
    <section
      className="run-banner"
      aria-label="Scheduled run"
      aria-live="polite"
    >
      <p className="flex flex-wrap items-center gap-2">
        <CalendarClock size={15} aria-hidden />
        <span>
          Scheduled run · {run.scheduleName} · Run {run.runNumber}
          {maxRuns ? ` of ${maxRuns}` : ""} · {STATUS_LABEL[run.status]}
        </span>
        <Link href="/runs" className="ml-auto">
          All runs
        </Link>
      </p>
      {run.status === "awaiting_approval" && run.approvalDeadline && (
        <p>
          Waiting for your approval until{" "}
          <time dateTime={run.approvalDeadline}>
            {localTime(run.approvalDeadline)}
          </time>
          . If nobody answers by then, nothing runs.
        </p>
      )}
      {reason && <p>{reason}</p>}
      {run.summary && <p>Summary: {run.summary}</p>}
      {noteEditable ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-note`}>Note for the next run</label>
          <Textarea
            id={`${id}-note`}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-describedby={`${id}-note-hint`}
          />
          <small id={`${id}-note-hint`}>
            The next run reads this as the persona&apos;s own note. Leave it
            empty to clear it.
          </small>
          <div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? "Saving…" : "Save note"}
            </Button>
          </div>
        </div>
      ) : (
        run.nextNote && (
          <p>Note for the next run (already used): {run.nextNote}</p>
        )
      )}
      <p role="status" className={message ? undefined : "sr-only"}>
        {message}
      </p>
    </section>
  );
}

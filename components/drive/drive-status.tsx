"use client";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { LocalTime } from "@/components/local-time";
import {
  checkDriveNow,
  dismissRemovedDriveSource,
  getDriveStatus,
  setDriveAutoCheck,
} from "@/lib/server/actions/drive";
import type {
  DriveCheckDTO,
  DriveRemovedDTO,
  DriveStatusDTO,
} from "@/lib/drive/types";

/**
 * 006 US2 (T033): the persona's Google Drive status in the Knowledge tab: the last check,
 * a pause reason with the way to fix it, Check now, the daily check switch, and files
 * removed from Drive with their reason. Changes are announced in a polite live region.
 */
const REMOVED_REASON: Record<DriveRemovedDTO["reason"], string> = {
  deleted_or_unshared: "deleted in Drive or no longer shared with you",
  moved_out: "moved out of the selected folder",
  trashed: "moved to the trash",
  unsupported_now: "its file type is no longer supported",
  too_large: "now too large",
};

function summary(check: DriveCheckDTO): string {
  switch (check.outcome) {
    case "running":
      return "Checking Google Drive…";
    case "complete": {
      const parts = [
        check.changed && `${check.changed} updated`,
        check.removed && `${check.removed} removed`,
        check.addedPending && `${check.addedPending} new to review`,
      ].filter(Boolean);
      return parts.length ? parts.join(", ") : "No changes";
    }
    case "partial":
      return (
        check.reason ?? "The check stopped early; the next check continues."
      );
    case "paused":
      return check.reason ?? "Checking is paused.";
    case "failed":
      return check.reason ?? "The check failed.";
  }
}

export function DriveStatus({
  personaId,
  hasDrive,
  onChanged,
}: {
  personaId: string;
  hasDrive: boolean;
  onChanged: () => void;
}) {
  const id = useId();
  const [status, setStatus] = useState<DriveStatusDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void getDriveStatus({ personaId }).then((r) => {
      if (live && r.ok) setStatus(r.data);
    });
    return () => {
      live = false;
    };
  }, [personaId, hasDrive]);

  async function refresh() {
    const r = await getDriveStatus({ personaId });
    if (r.ok) setStatus(r.data);
  }

  async function act(
    fn: () => Promise<{ ok: boolean; error?: { message: string } }>,
    done: string,
  ) {
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      const r = await fn();
      if (!r.ok) setError(r.error?.message ?? "Something went wrong");
      else setMessage(done);
      await refresh();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  if (!status || (!hasDrive && !status.removed.length)) return null;
  const last = status.lastChecks[0];

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-2">
      <h4 id={`${id}-title`}>Google Drive</h4>
      <p>
        {last ? (
          <>
            Last checked{" "}
            <LocalTime iso={last.finishedAt ?? last.startedAt} withDate />:{" "}
            {summary(last)}
          </>
        ) : (
          "Not checked yet."
        )}
      </p>
      {status.pausedReason && (
        <p role="alert" className="flex items-center gap-2">
          <TriangleAlert size={14} aria-hidden />
          <span>
            {status.pausedReason}{" "}
            <Link
              href={`/personas/${personaId}/edit?tab=tools`}
              className="underline"
            >
              Open the Tools tab
            </Link>
          </span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void act(
              () => checkDriveNow({ personaId }),
              "Drive check finished.",
            )
          }
        >
          <RefreshCw size={14} aria-hidden />
          {busy ? "Checking…" : "Check now"}
        </Button>
        <span className="flex items-center gap-2">
          <Switch
            checked={status.autoCheck}
            aria-labelledby={`${id}-auto`}
            disabled={busy}
            onCheckedChange={(enabled) =>
              void act(
                () => setDriveAutoCheck({ personaId, enabled }),
                enabled ? "Daily Drive check on." : "Daily Drive check off.",
              )
            }
          />
          <span id={`${id}-auto`}>Check Google Drive daily</span>
        </span>
      </div>
      {status.removed.length > 0 && (
        <ul aria-label="Removed from Google Drive" className="grid gap-1">
          {status.removed.map((r) => (
            <li key={r.sourceId} className="flex flex-wrap items-center gap-2">
              <span>
                <b>{r.title}</b> was removed: {REMOVED_REASON[r.reason]}.
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                aria-label={`Dismiss ${r.title}`}
                onClick={() =>
                  void act(
                    () => dismissRemovedDriveSource({ sourceId: r.sourceId }),
                    `${r.title} dismissed.`,
                  )
                }
              >
                Dismiss
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <p role="status" aria-live="polite" className="text-sm">
        {message}
      </p>
    </section>
  );
}

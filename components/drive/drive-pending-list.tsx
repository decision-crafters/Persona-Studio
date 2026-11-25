"use client";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  decidePendingDriveFiles,
  listPendingDriveFiles,
} from "@/lib/server/actions/drive";
import type { DrivePendingDTO } from "@/lib/drive/types";
import { plural } from "@/lib/plural";

/**
 * 006 US3 (T042, FR-010): new files found in a selected Drive folder wait here. Nothing
 * is added until the owner confirms; a declined file isn't offered again unless it
 * changes. Confirm or decline one file, several, or all listed.
 */
export function DrivePendingList({
  personaId,
  version,
  onChanged,
}: {
  personaId: string;
  /** Bumped by the panel after anything that may find new files (a check, an add). */
  version: number;
  onChanged: () => void;
}) {
  const id = useId();
  const [pending, setPending] = useState<DrivePendingDTO[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void listPendingDriveFiles({ personaId }).then((r) => {
      if (live && r.ok) setPending(r.data.pending);
    });
    return () => {
      live = false;
    };
  }, [personaId, version]);

  async function decide(decision: "confirm" | "decline", ids: string[]) {
    if (!ids.length) return;
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      const r = await decidePendingDriveFiles({ personaId, ids, decision });
      if (!r.ok) {
        setError(r.error.message);
        return;
      }
      const n = r.data.decided.length;
      const skipped = r.data.skipped?.length ?? 0;
      setMessage(
        `${decision === "confirm" ? "Added" : "Declined"} ${plural(n, "file")}.` +
          (skipped ? ` ${skipped} couldn't be added and still wait.` : ""),
      );
      setSelected(new Set());
      const next = await listPendingDriveFiles({ personaId });
      if (next.ok) setPending(next.data.pending);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  if (!pending.length && !message) return null;
  const chosen = selected.size ? [...selected] : pending.map((p) => p.id);

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-2">
      <h4 id={`${id}-title`}>New in your Drive folders</h4>
      {pending.length > 0 && (
        <>
          <p>
            These files appeared in folders you added. They aren&rsquo;t used
            until you add them.
          </p>
          <ul aria-label="Files waiting for you" className="grid gap-1">
            {pending.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id={`${id}-${p.id}`}
                  checked={selected.has(p.id)}
                  onChange={() =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      if (next.has(p.id)) next.delete(p.id);
                      else next.add(p.id);
                      return next;
                    })
                  }
                />
                <label htmlFor={`${id}-${p.id}`}>
                  {p.title} <small>in {p.selectionTitle}</small>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() => void decide("confirm", chosen)}
            >
              {selected.size ? `Add ${selected.size} selected` : "Add all"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void decide("decline", chosen)}
            >
              {selected.size
                ? `Decline ${selected.size} selected`
                : "Decline all"}
            </Button>
          </div>
        </>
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

"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { LocalTime } from "@/components/local-time";
import { acceptOutcome, discardOutcome } from "@/lib/server/actions/rooms";
import type {
  OutcomeDraftDTO,
  OutcomeRevisionDTO,
} from "@/lib/server/rooms/outcomes";

/**
 * A room's outcome (002 US4; FR-016–FR-020): draft, review, edit, accept or discard. A
 * held draft (HOLD) shows why and needs the owner's resolution note before it can be
 * accepted. Accepted revisions are listed newest first and never change.
 */
export function OutcomePanel({
  roomId,
  members,
  facilitatorPersonaId,
  canDraft,
  draft,
  revisions,
}: {
  roomId: string;
  members: { personaId: string; name: string }[];
  facilitatorPersonaId: string | null;
  /** False while a round runs or before there are replies. */
  canDraft: boolean;
  draft: OutcomeDraftDTO | null;
  revisions: OutcomeRevisionDTO[];
}) {
  const id = useId();
  const router = useRouter();
  const [drafter, setDrafter] = useState(
    facilitatorPersonaId ?? members[0]?.personaId ?? "",
  );
  const [summary, setSummary] = useState(draft?.summary ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenDraft, setSeenDraft] = useState(draft?.outcomeId ?? null);
  if ((draft?.outcomeId ?? null) !== seenDraft) {
    setSeenDraft(draft?.outcomeId ?? null);
    setSummary(draft?.summary ?? "");
    setNote("");
  }
  const nameOf = (personaId: string | null) =>
    members.find((m) => m.personaId === personaId)?.name ??
    "A persona no longer in this room";

  async function run(fn: () => Promise<{ ok: boolean; message?: string }>) {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.message ?? "Something went wrong. Try again.");
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const draftNow = () =>
    run(async () => {
      const res = await fetch(`/api/rooms/${roomId}/outcome-draft`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ drafterPersonaId: drafter }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      return { ok: res.ok, message: json.error?.message };
    });

  return (
    <section
      className="editor-surface room-outcome"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`}>Outcome</h2>
      <p>
        A record of what the room concluded. Nothing is kept until you accept
        it, and accepting changes nothing else.
      </p>
      {!draft && (
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor={`${id}-drafter`} className="flex flex-col">
            <small>Drafted by</small>
            <select
              id={`${id}-drafter`}
              value={drafter}
              onChange={(e) => setDrafter(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.personaId} value={m.personaId}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            disabled={!canDraft || busy || !drafter}
            onClick={() => void draftNow()}
          >
            {busy ? "Drafting…" : "Draft outcome"}
          </Button>
        </div>
      )}

      {draft && (
        <div
          role="group"
          aria-label="Draft outcome"
          className="room-draft"
          id={`outcome-${draft.outcomeId}`}
        >
          <p>
            <Badge variant={draft.holdReason ? "destructive" : "secondary"}>
              {draft.holdReason ? "HOLD" : "Draft"}
            </Badge>{" "}
            Drafted by {nameOf(draft.draftedByPersonaId)} · judged from{" "}
            {draft.judgedFrom.length}{" "}
            {draft.judgedFrom.length === 1 ? "reply" : "replies"}
          </p>
          {draft.holdReason && <p role="note">On hold: {draft.holdReason}</p>}
          <ul aria-label="Positions">
            {draft.positions.map((p) => (
              <li key={p.personaId}>
                <strong>{p.name}:</strong> {p.position}
              </li>
            ))}
          </ul>
          <label htmlFor={`${id}-summary`}>Summary (you can edit it)</label>
          <Textarea
            id={`${id}-summary`}
            value={summary}
            maxLength={4000}
            onChange={(e) => setSummary(e.target.value)}
          />
          {draft.holdReason && (
            <>
              <label htmlFor={`${id}-note`}>
                How you resolved it (required to accept)
              </label>
              <Textarea
                id={`${id}-note`}
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
              />
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={
                busy || !summary.trim() || (!!draft.holdReason && !note.trim())
              }
              onClick={() =>
                void run(async () => {
                  const r = await acceptOutcome({
                    outcomeId: draft.outcomeId,
                    ...(summary.trim() !== draft.summary
                      ? { summary: summary.trim() }
                      : {}),
                    ...(note.trim() ? { resolutionNote: note.trim() } : {}),
                  });
                  return r.ok
                    ? { ok: true }
                    : { ok: false, message: r.error.message };
                })
              }
            >
              Accept as outcome
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const r = await discardOutcome({
                    outcomeId: draft.outcomeId,
                  });
                  return r.ok
                    ? { ok: true }
                    : { ok: false, message: r.error.message };
                })
              }
            >
              Discard
            </Button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}

      {revisions.length > 0 && (
        <>
          <h3>Revisions</h3>
          <ol aria-label="Outcome revisions">
            {revisions.map((r) => (
              <li key={r.outcomeId} id={`outcome-${r.outcomeId}`}>
                <p>
                  <strong>Revision {r.revision}</strong> ·{" "}
                  <LocalTime iso={r.acceptedAt} />
                  {r.edited && " · edited by you"}
                  {r.holdReason && " · resolved from hold"}
                </p>
                <p>{r.summary}</p>
                {r.resolutionNote && (
                  <p>
                    <small>Your resolution: {r.resolutionNote}</small>
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

"use client";
import { useId, useState } from "react";
import { CalendarClock, Check, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import { decideScheduleProposal } from "@/lib/server/actions/schedules";
import { describeCadence, type CadenceInput } from "@/lib/schedules/describe";
import type { Persona, ScheduleProposalPartData } from "@/lib/types";

/**
 * A schedule the persona proposed (012 US9; T086; contracts/awareness-and-delivery.md).
 * Nothing is created or changed until the owner accepts. The card shows the exact settings,
 * and for a change the current value next to each new one, the full instructions included,
 * since that text drives every unattended run. The owner can edit the name and
 * instructions before accepting, or reject.
 */
type Settings = Record<string, unknown>;

const LABELS: Record<string, string> = {
  name: "Name",
  instructions: "Instructions",
  cadence: "Repeats",
  timeZone: "Time zone",
  mode: "Mode",
  goalText: "Goal",
  maxRuns: "Maximum runs",
  endsAt: "End date",
};

function show(key: string, value: unknown, all: Settings): string {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "cadence") {
    const text = describeCadence(
      value as CadenceInput,
      String(all.timeZone ?? "UTC"),
    );
    return text[0].toUpperCase() + text.slice(1);
  }
  if (key === "mode")
    return value === "goal" ? "Repeat until a goal is met" : "Repeating";
  if (key === "endsAt")
    return new Date(String(value)).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  return String(value);
}

export function ScheduleProposalCard({
  proposal,
  persona,
}: {
  proposal: ScheduleProposalPartData;
  persona: Persona;
}) {
  const id = useId();
  const [status, setStatus] = useState(proposal.status);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(String(proposal.proposed.name ?? ""));
  const [instructions, setInstructions] = useState(
    String(proposal.proposed.instructions ?? ""),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const isUpdate = proposal.action === "update";
  const current = proposal.current ?? {};
  // What the schedule would look like: for a change, the current settings plus the new ones.
  const after: Settings = isUpdate
    ? { ...current, ...proposal.proposed }
    : proposal.proposed;
  const keys = isUpdate
    ? Object.keys(proposal.proposed).filter((k) => k in LABELS)
    : Object.keys(LABELS).filter(
        (k) =>
          k in proposal.proposed &&
          (proposal.proposed.mode === "goal" ||
            !["goalText", "maxRuns", "endsAt"].includes(k)),
      );

  async function decide(decision: "accept" | "reject") {
    setBusy(true);
    setError(null);
    const edits: Settings = {};
    if (editing && decision === "accept") {
      if (name !== String(proposal.proposed.name ?? "")) edits.name = name;
      if (instructions !== String(proposal.proposed.instructions ?? ""))
        edits.instructions = instructions;
    }
    const r = await decideScheduleProposal({
      proposalId: proposal.proposalId,
      decision,
      ...(Object.keys(edits).length ? { edits } : {}),
    });
    setBusy(false);
    if (!r.ok) {
      setError(
        r.error.code === "conflict"
          ? "This proposal was already decided. Check the Schedules tab."
          : r.error.message,
      );
      return;
    }
    const next = decision === "accept" ? "accepted" : "rejected";
    setStatus(next);
    setEditing(false);
    setAnnouncement(outcome(next));
  }

  function outcome(s: typeof status): string {
    if (s === "accepted")
      return isUpdate
        ? "Accepted: the schedule was changed."
        : "Accepted: the schedule was created.";
    if (s === "rejected")
      return isUpdate
        ? "Rejected. Nothing changed."
        : "Rejected. Nothing was created.";
    return "";
  }

  return (
    <section
      className="approval-card schedule-proposal"
      style={personaStyle(persona)}
      aria-label={`${persona.name} proposes a schedule`}
      data-status={status}
    >
      <div className="flex items-center gap-2">
        <Portrait persona={persona} size={24} />
        <span>
          <b>{persona.name}</b>{" "}
          {status === "proposed"
            ? isUpdate
              ? "proposes a change to a schedule"
              : "proposes a schedule"
            : "· schedule proposal"}
        </span>
        <CalendarClock size={14} className="ml-auto" aria-hidden />
      </div>
      {status === "proposed" && <p>Nothing is scheduled until you accept.</p>}
      {editing ? (
        <div role="group" aria-label="Edit the proposal">
          <label htmlFor={`${id}-name`}>Name</label>
          <Input
            id={`${id}-name`}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <label htmlFor={`${id}-instructions`}>Instructions</label>
          <Textarea
            id={`${id}-instructions`}
            maxLength={4000}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </div>
      ) : (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
          {keys.map((k) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{LABELS[k]}</dt>
              <dd className="min-w-0 break-words whitespace-pre-wrap">
                {isUpdate ? (
                  <>
                    <span>Now: {show(k, current[k], current)}</span>
                    <br />
                    <span>
                      <b>Proposed:</b> {show(k, after[k], after)}
                    </span>
                  </>
                ) : (
                  show(k, after[k], after)
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {status === "proposed" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={
              busy || (editing && (!name.trim() || !instructions.trim()))
            }
            onClick={() => void decide("accept")}
          >
            <Check data-icon="inline-start" />
            Accept
          </Button>
          {!editing && !isUpdate && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setEditing(true)}
            >
              <Pencil data-icon="inline-start" />
              Edit
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void decide("reject")}
          >
            <X data-icon="inline-start" />
            Reject
          </Button>
        </div>
      ) : (
        <p>{outcome(status)}</p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </section>
  );
}

"use client";
import { useId, useState } from "react";
import { Brain, Check, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import { decideMemoryProposal } from "@/lib/server/actions/memory";
import { MEMORY_TEXT_MAX } from "@/lib/memory-states";
import type { MemoryProposalPartData, Persona } from "@/lib/types";

/**
 * T095 (FR-026, roadmap C-12): a memory the persona proposed. Nothing is stored or
 * used until the owner accepts this one proposal, as written or edited. Each card is
 * decided on its own (no bulk accept), and the decision is announced in a live region.
 * Proposals never block the composer: one left unanswered just stays pending.
 */
export function MemoryProposalCard({
  proposal,
  persona,
}: {
  proposal: MemoryProposalPartData;
  persona: Persona;
}) {
  const fieldId = useId();
  const [status, setStatus] = useState(proposal.status);
  const [text, setText] = useState(proposal.text);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(proposal.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  async function decide(decision: "accept" | "reject", edited?: string) {
    setBusy(true);
    setError(null);
    const r = await decideMemoryProposal({
      memoryId: proposal.memoryId,
      decision,
      ...(edited !== undefined ? { text: edited } : {}),
    });
    setBusy(false);
    if (!r.ok) {
      setError(
        r.error.code === "conflict"
          ? "This proposal was already decided. Check the Memory tab."
          : r.error.message,
      );
      return;
    }
    setStatus(r.data.status);
    if (edited !== undefined) setText(edited.trim());
    setEditing(false);
    setAnnouncement(
      r.data.status === "accepted"
        ? `Saved to ${persona.name}'s memory.`
        : "Proposal rejected. Nothing was saved.",
    );
  }

  return (
    <section
      className="approval-card memory-card"
      style={personaStyle(persona)}
      aria-label={`Memory proposal from ${persona.name}`}
      data-status={status}
    >
      <div className="flex items-center gap-2">
        <Portrait persona={persona} size={24} />
        <span>
          <b>{persona.name}</b>{" "}
          {status === "proposed" ? "would like to remember" : "· memory"}
        </span>
        <Brain size={14} className="ml-auto" aria-hidden />
      </div>
      {editing ? (
        <div className="mt-3 flex flex-col gap-2">
          <label htmlFor={fieldId} className="text-xs">
            Memory text
          </label>
          <Textarea
            id={fieldId}
            rows={3}
            maxLength={MEMORY_TEXT_MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
      ) : (
        <blockquote className="mt-3 text-sm">{text}</blockquote>
      )}
      <MemoryOriginNote proposal={proposal} />
      {proposal.similarExists ? (
        <small className="text-muted-foreground">
          A similar memory already exists.
        </small>
      ) : null}
      {status === "proposed" ? (
        <>
          <p>Nothing is saved until you accept.</p>
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <>
                <Button
                  size="sm"
                  disabled={busy || !draft.trim()}
                  onClick={() => decide("accept", draft)}
                >
                  <Check data-icon="inline-start" />
                  Save and accept
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false);
                    setDraft(text);
                  }}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => decide("accept")}
                >
                  <Check data-icon="inline-start" />
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setEditing(true)}
                >
                  <Pencil data-icon="inline-start" />
                  Edit and accept
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => decide("reject")}
                >
                  <X data-icon="inline-start" />
                  Reject
                </Button>
              </>
            )}
          </div>
        </>
      ) : (
        <p className="flex items-center gap-1">
          {status === "accepted" ? (
            <>
              <Check size={13} aria-hidden />
              Saved to memory. Edit or delete it in the Memory tab.
            </>
          ) : status === "deleted" ? (
            <>
              <X size={13} aria-hidden />
              Saved, then deleted in the Memory tab. It no longer reaches
              replies.
            </>
          ) : (
            <>
              <X size={13} aria-hidden />
              Rejected. Nothing was saved.
            </>
          )}
        </p>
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

/**
 * What prompted the proposal (009 FR-019a, threat-model I5). A proposal that came from a
 * document or tool result, not from the user, is flagged so a planted memory stands out.
 */
function MemoryOriginNote({
  proposal,
}: {
  proposal: {
    originMessageId?: string;
    originKind?: string;
    originMatch?: string;
    originLabel?: string;
    originExcerpt?: string;
  };
}) {
  const quote = proposal.originExcerpt ? ` “${proposal.originExcerpt}”` : "";
  switch (proposal.originKind) {
    case "message":
      return (
        <small className="mt-2 text-muted-foreground" data-origin="message">
          From your message:{quote}
        </small>
      );
    case "passage":
    case "tool":
      return (
        <small
          role="note"
          className="mt-2"
          data-origin={proposal.originKind}
          data-match={proposal.originMatch ?? "strong"}
        >
          {proposal.originMatch === "partial" ? (
            <>
              <b>May not be from you.</b> This may have come from{" "}
            </>
          ) : (
            <>
              <b>Not from you.</b> This came from{" "}
            </>
          )}
          {proposal.originKind === "passage"
            ? "a knowledge passage"
            : "a tool result"}
          {proposal.originLabel ? ` (${proposal.originLabel})` : ""}:{quote}.
          Check it before accepting.
        </small>
      );
    case "model":
      return (
        <small className="mt-2 text-muted-foreground" data-origin="model">
          {proposal.originMessageId
            ? "Suggested by the persona during this conversation; it isn't quoted from your message."
            : "Suggested by the persona during this conversation."}
        </small>
      );
    default:
      return (
        <small className="mt-2 text-muted-foreground">
          {proposal.originMessageId
            ? "From your message above"
            : "From this conversation"}
        </small>
      );
  }
}

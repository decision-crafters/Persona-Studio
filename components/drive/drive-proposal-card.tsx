"use client";
import { useState } from "react";
import { Check, HardDrive, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import { decideDriveDocumentProposal } from "@/lib/server/actions/drive";
import type { DriveDocumentPreviewDTO } from "@/lib/drive/types";
import type { DriveDocumentProposalPartData, Persona } from "@/lib/types";
import { SaveToDriveDialog } from "./save-to-drive-dialog";

/**
 * A Drive document the persona proposed (006 US5-3, T052, FR-019–FR-021). The card shows
 * the full content, Sources section included. Nothing reaches Drive unless the owner
 * approves here and then confirms in the save dialog, where they pick the name and folder.
 * Declining creates nothing.
 */
export function DriveProposalCard({
  proposal,
  persona,
}: {
  proposal: DriveDocumentProposalPartData;
  persona: Persona;
}) {
  const [status, setStatus] = useState(proposal.status);
  const [preview, setPreview] = useState<DriveDocumentPreviewDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  async function decide(decision: "approve" | "decline") {
    setBusy(true);
    setError(null);
    const r = await decideDriveDocumentProposal({
      creationId: proposal.creationId,
      decision,
    });
    setBusy(false);
    if (!r.ok) {
      setError(
        r.error.code === "conflict"
          ? "This proposal was already decided."
          : r.error.message,
      );
      return;
    }
    if (decision === "decline") {
      setStatus("declined");
      setAnnouncement(outcome("declined"));
      return;
    }
    setStatus("prepared");
    setPreview(r.data as DriveDocumentPreviewDTO);
  }

  function outcome(s: typeof status): string {
    if (s === "prepared")
      return "Approved. It isn't saved until you press Save to Drive.";
    if (s === "created") return "Saved to Google Drive.";
    if (s === "failed")
      return "Google Drive didn't create the file. It isn't retried.";
    if (s === "declined") return "Declined. Nothing was created.";
    return "";
  }

  const sources = proposal.sourceCount
    ? ` · ${proposal.sourceCount} ${proposal.sourceCount === 1 ? "source" : "sources"}`
    : "";

  return (
    <section
      className="approval-card drive-proposal"
      style={personaStyle(persona)}
      aria-label={`${persona.name} proposes a Drive document`}
      data-status={status}
    >
      <div className="flex items-center gap-2">
        <Portrait persona={persona} size={24} />
        <span>
          <b>{persona.name}</b>{" "}
          {status === "proposed"
            ? "proposes a Google Drive document"
            : "· Drive document proposal"}
        </span>
        <HardDrive size={14} className="ml-auto" aria-hidden />
      </div>
      {status === "proposed" && (
        <p>Nothing is saved to your Drive unless you approve and confirm.</p>
      )}
      <p>
        <b>{proposal.title}</b>
        {sources}
      </p>
      <pre
        tabIndex={0}
        aria-label="Proposed document content"
        className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-md border p-2 text-sm"
      >
        {proposal.content}
      </pre>
      {status === "proposed" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void decide("approve")}
          >
            <Check data-icon="inline-start" />
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void decide("decline")}
          >
            <X data-icon="inline-start" />
            Decline
          </Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p>{outcome(status)}</p>
          {status === "prepared" && !preview && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void decide("approve")}
            >
              <HardDrive data-icon="inline-start" />
              Continue saving
            </Button>
          )}
        </div>
      )}
      {preview && (
        <SaveToDriveDialog
          personaId={persona.id}
          origin={{ kind: "proposal", preview }}
          onCreated={(s) => {
            setStatus(s);
            setAnnouncement(outcome(s));
          }}
          onOpenChange={(open) => !open && setPreview(null)}
        />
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

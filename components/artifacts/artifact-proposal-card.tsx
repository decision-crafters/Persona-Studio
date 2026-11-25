"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import { ReplyMarkdown } from "@/components/chat/reply-markdown";
import { ArtifactDiff } from "@/components/artifacts/artifact-diff";
import { decideArtifactProposalAction } from "@/lib/server/actions/artifacts";
import type { ArtifactProposalPartData } from "@/lib/artifacts/types";
import type { Persona } from "@/lib/types";
import { plural } from "@/lib/plural";

/**
 * A persona's request to create or revise an artifact (011 US2, C-11). Nothing is
 * saved until the owner approves this card.
 */
export function ArtifactProposalCard({
  proposal,
  persona,
}: {
  proposal: ArtifactProposalPartData;
  persona: Persona;
}) {
  const [status, setStatus] = useState(proposal.status);
  const [artifactId, setArtifactId] = useState(proposal.createdArtifactId);
  const [version, setVersion] = useState(proposal.createdVersion);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const actionLabel =
    proposal.action === "create"
      ? "New artifact"
      : `Revise v${proposal.baseVersion ?? "?"} → v${(proposal.baseVersion ?? 0) + 1}`;

  async function decide(decision: "approve" | "decline") {
    setBusy(true);
    setError("");
    const result = await decideArtifactProposalAction({
      proposalId: proposal.proposalId,
      decision,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      setAnnouncement(result.error.message);
      return;
    }
    setStatus(result.data.status);
    if (result.data.artifactId) setArtifactId(result.data.artifactId);
    if (result.data.version) setVersion(result.data.version);
    setAnnouncement(
      result.data.status === "approved"
        ? `Saved ${proposal.title} as version ${result.data.version}.`
        : `Declined ${proposal.title}. Nothing was saved.`,
    );
  }

  return (
    <article
      className="rounded-xl border p-3"
      style={personaStyle(persona)}
      aria-label={`${persona.name} proposes an artifact`}
    >
      <p className="mb-2 flex items-center gap-2 text-sm">
        <Portrait persona={persona} size={22} decorative />
        <span className="font-medium">{persona.name}</span>
        <span>{actionLabel}</span>
      </p>
      <h3 className="text-base font-semibold">{proposal.title}</h3>
      {proposal.summary ? <p className="text-sm">{proposal.summary}</p> : null}
      {proposal.action === "revise" && proposal.diffPreview ? (
        <ArtifactDiff lines={proposal.diffPreview} />
      ) : proposal.action === "revise" ? (
        <p>This revision is too large to show as a line diff.</p>
      ) : (
        <ReplyMarkdown
          text={proposal.content}
          known={new Set()}
          renderChip={(label) => <span>[{label}]</span>}
        />
      )}
      <p className="text-muted-foreground text-xs">
        {proposal.citationCount === 0
          ? "No citations attached."
          : plural(proposal.citationCount, "citation")}
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {status === "proposed" ? (
        <div className="mt-2 flex gap-2">
          <Button
            type="button"
            disabled={busy}
            onClick={() => void decide("approve")}
          >
            <Check aria-hidden /> Approve
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void decide("decline")}
          >
            <X aria-hidden /> Decline
          </Button>
        </div>
      ) : (
        <p>
          {status === "approved" ? "Approved." : "Declined."}
          {artifactId ? (
            <>
              {" "}
              <Link href={`/artifacts/${artifactId}`}>
                Open {proposal.title}
                {version ? ` v${version}` : ""}
              </Link>
            </>
          ) : null}
        </p>
      )}
    </article>
  );
}

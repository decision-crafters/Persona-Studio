"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { decideSourceProposal } from "@/lib/server/actions/research";
import type { SourceProposalView } from "@/lib/server/runs/research/view";

/**
 * Sources from a brief (007 US2, T045). Each cited page can be added to the persona's
 * knowledge or rejected, one at a time; there is no "add all" (FR-008). While the owner's
 * review of approvals is pending, only rejecting is offered, and the list says why.
 */
const STATUS: Record<SourceProposalView["status"], string> = {
  proposed: "Proposed",
  approved: "Added to knowledge",
  rejected: "Rejected",
  already_in_knowledge: "Already in knowledge",
};

export function SourceProposals({
  proposals,
  personaName,
  approvalsEnabled,
}: {
  proposals: SourceProposalView[];
  personaName: string;
  approvalsEnabled: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!proposals.length) return null;

  const decide = async (
    p: SourceProposalView,
    decision: "approve" | "reject",
  ) => {
    setBusy(p.id);
    setMessage(null);
    try {
      const r = await decideSourceProposal({ proposalId: p.id, decision });
      setMessage(
        r.ok
          ? decision === "approve"
            ? `Added "${p.title}" to ${personaName}'s knowledge. It will be read and indexed shortly.`
            : `Rejected "${p.title}".`
          : r.error.message,
      );
      router.refresh();
    } catch {
      setMessage("Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="editor-surface" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Sources</h2>
      <p className="text-sm text-foreground">
        {approvalsEnabled
          ? `Add a source to ${personaName}'s knowledge, one at a time, or reject it.`
          : `Adding sources to ${personaName}'s knowledge is waiting for the owner's review. You can reject sources now.`}
      </p>
      <ul className="flex flex-col gap-3" aria-label="Proposed sources">
        {proposals.map((p) => (
          <li key={p.id} className="flex flex-col gap-1">
            <span>
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-foreground underline underline-offset-4"
              >
                {p.title}
              </a>{" "}
              <Badge variant="secondary">{STATUS[p.status]}</Badge>
            </span>
            {p.status === "proposed" && (
              <span className="flex flex-wrap gap-2">
                {approvalsEnabled && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy !== null}
                    aria-label={`Add to knowledge: ${p.title}`}
                    onClick={() => decide(p, "approve")}
                  >
                    Add to knowledge
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  aria-label={`Reject: ${p.title}`}
                  onClick={() => decide(p, "reject")}
                >
                  Reject
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <p role="status" aria-live="polite" className="text-sm text-foreground">
        {message}
      </p>
    </section>
  );
}

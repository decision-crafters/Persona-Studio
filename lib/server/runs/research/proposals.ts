import "server-only";
import { z } from "zod";
import type { Db } from "../../db/client";
import { fail, ok, type ActionResult } from "../../actions/result";
import { addUrlSource } from "../../knowledge-service";
import * as repo from "../../repos/research";
import { SOURCE_PROPOSALS_REVIEWED } from "./proposal-review";

/**
 * Source proposals (007 US2, FR-008, SC-003; research R12). A brief proposes each page it
 * cites; the owner approves or rejects each one on its own. Nothing enters knowledge
 * without that approval, and there is no bulk action.
 */

const decideInput = z.object({
  proposalId: z.string().min(1),
  decision: z.enum(["approve", "reject"]),
});

export type DecideDeps = {
  /** The review gate; tests pass it. Production uses the reviewed literal. */
  reviewed?: boolean;
  /** Adds the URL source; tests pass a fake (fixture hosts don't resolve). */
  addUrl?: typeof addUrlSource;
};

const STATUS_WORDS: Record<string, string> = {
  approved: "already added to knowledge",
  rejected: "already rejected",
  already_in_knowledge: "already in this persona's knowledge",
  proposed: "still proposed",
};

/**
 * Approves or rejects one proposal. Only a `proposed` proposal moves, through a
 * conditional update, so concurrent approvals add exactly one source. An approval that
 * `addUrlSource` refuses returns that error unchanged and the proposal goes back to
 * `proposed`.
 */
export async function decideSourceProposal(
  db: Db,
  ownerId: string,
  raw: unknown,
  deps: DecideDeps = {},
): Promise<
  ActionResult<{
    proposalId: string;
    status: "approved" | "rejected";
    knowledgeSourceId?: string;
  }>
> {
  const p = decideInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Choose a source to decide");
  const { proposalId, decision } = p.data;
  const proposal = await repo.getSourceProposal(db, ownerId, proposalId);
  if (!proposal) return fail("not_found", "Source not found");
  const conflict = async () => {
    const now = await repo.getSourceProposal(db, ownerId, proposalId);
    const status = now?.status ?? proposal.status;
    return fail(
      "conflict",
      `This source is ${STATUS_WORDS[status] ?? status}.`,
      { status },
    );
  };
  if (decision === "reject") {
    if (!(await repo.claimSourceProposal(db, ownerId, proposalId, "rejected")))
      return conflict();
    return ok({ proposalId, status: "rejected" as const });
  }
  if (!(deps.reviewed ?? SOURCE_PROPOSALS_REVIEWED))
    return fail(
      "forbidden",
      "Adding research sources to knowledge is waiting for the owner's review.",
    );
  if (!(await repo.claimSourceProposal(db, ownerId, proposalId, "approved")))
    return conflict();
  let added: Awaited<ReturnType<typeof addUrlSource>>;
  try {
    added = await (deps.addUrl ?? addUrlSource)(db, ownerId, {
      personaId: proposal.personaId,
      url: proposal.url,
    });
  } catch (e) {
    await repo.releaseSourceProposal(db, ownerId, proposalId);
    throw e;
  }
  if (!added.ok) {
    await repo.releaseSourceProposal(db, ownerId, proposalId);
    return added;
  }
  await repo.setProposalKnowledgeSource(
    db,
    ownerId,
    proposalId,
    added.data.sourceId,
  );
  return ok({
    proposalId,
    status: "approved" as const,
    knowledgeSourceId: added.data.sourceId,
  });
}

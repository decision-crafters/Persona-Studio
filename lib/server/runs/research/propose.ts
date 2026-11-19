import "server-only";
import type { Db } from "../../db/client";
import { listSources } from "../../repos/knowledge";
import * as repo from "../../repos/research";
import { normalizeUrl } from "./url";

/*
 * 007 US2 (research R12): proposing a brief's cited pages. It runs inside the workflow's
 * composeBrief step, so it stays apart from decideSourceProposal (proposals.ts), whose
 * knowledge-service import can't load in the step bundle.
 */

/**
 * Proposes each page the brief cites, once per run. A page whose normalized address is
 * already one of the persona's knowledge sources (not deleted) is `already_in_knowledge`.
 * A proposal that exists, whatever its status, is left as it is: a rejected page isn't
 * proposed again.
 */
export async function proposeCitedPages(
  db: Db,
  ownerId: string,
  runId: string,
  personaId: string,
) {
  const [citations, pages, known] = await Promise.all([
    repo.listResearchCitations(db, ownerId, runId),
    repo.listResearchPages(db, ownerId, runId),
    listSources(db, ownerId, personaId),
  ]);
  const inKnowledge = new Set(
    known
      .map((k) => (k.url ? normalizeUrl(k.url) : null))
      .filter((u): u is string => !!u),
  );
  const byId = new Map(pages.map((p) => [p.id, p]));
  const cited = [
    ...new Set(citations.map((c) => c.pageId).filter((x): x is string => !!x)),
  ];
  for (const pageId of cited) {
    const page = byId.get(pageId);
    if (!page) continue;
    const url = normalizeUrl(page.url) ?? page.url;
    await repo.createSourceProposal(db, ownerId, {
      runId,
      personaId,
      pageId,
      url,
      title: page.title || url,
      status: inKnowledge.has(url) ? "already_in_knowledge" : "proposed",
    });
  }
}

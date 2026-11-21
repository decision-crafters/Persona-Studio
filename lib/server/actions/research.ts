"use server";
import { z } from "zod";
import { getDb } from "../db/client";
import { withOwner } from "../require-owner";
import { fail } from "./result";
import * as engine from "../runs/engine";
import { getResearchRunView } from "../runs/research/view";
import * as proposals from "../runs/research/proposals";
import * as history from "../runs/research/history";

/**
 * Research run Server Actions (007 contracts/server-actions.md, T033). Each re-checks the
 * owner. The run grant (research R4) must be given explicitly with `grant: true`.
 */
const startInput = z.object({
  personaId: z.string().min(1),
  question: z.string().trim().min(3).max(500),
  scopeNote: z.string().trim().max(1000).optional(),
  searchToolId: z.string().min(1),
  grant: z.boolean().optional(),
  maxSearches: z.number().int().min(1).max(20).optional(),
  maxPages: z.number().int().min(1).max(40).optional(),
  readerToolId: z.string().min(1).optional(),
  readerGrant: z.boolean().optional(),
  finderToolId: z.string().min(1).optional(),
  finderStatusToolId: z.string().min(1).optional(),
  finderGrant: z.boolean().optional(),
});

export async function listSearchTools(input: { personaId: string }) {
  return withOwner(async (o) => {
    const p = z.object({ personaId: z.string().min(1) }).safeParse(input);
    if (!p.success) return fail("invalid_input", "Choose a persona");
    return {
      ok: true as const,
      data: await engine.listSearchTools(
        await getDb(),
        o.ownerId,
        p.data.personaId,
      ),
    };
  });
}

export async function startResearchRun(input: z.input<typeof startInput>) {
  return withOwner(async (o) => {
    const p = startInput.safeParse(input);
    if (!p.success)
      return fail("invalid_input", "Ask a question of 3 to 500 characters");
    return engine.startResearchRun(await getDb(), o.ownerId, p.data);
  });
}

export async function stopResearchRun(input: { runId: string }) {
  return withOwner(async (o) => {
    const p = z.object({ runId: z.string().min(1) }).safeParse(input);
    if (!p.success) return fail("invalid_input", "Choose a run");
    return engine.requestResearchStop(await getDb(), o.ownerId, p.data.runId);
  });
}

export async function getResearchRun(input: { runId: string }) {
  return withOwner(async (o) => {
    const p = z.object({ runId: z.string().min(1) }).safeParse(input);
    if (!p.success) return fail("invalid_input", "Choose a run");
    const view = await getResearchRunView(
      await getDb(),
      o.ownerId,
      p.data.runId,
    );
    return view
      ? { ok: true as const, data: view }
      : fail("not_found", "Research run not found");
  });
}

/** Approve or reject one proposed source (US2). There is no bulk variant (FR-008). */
export async function decideSourceProposal(input: {
  proposalId: string;
  decision: "approve" | "reject";
}) {
  return withOwner(async (o) =>
    proposals.decideSourceProposal(await getDb(), o.ownerId, input),
  );
}

/** A persona's research runs, newest first (US3). */
export async function listResearchRuns(input: { personaId: string }) {
  return withOwner(async (o) =>
    history.listResearchRuns(await getDb(), o.ownerId, input),
  );
}

/** Delete one finished run; `confirm: true` is required (US3, FR-011). */
export async function deleteResearchRun(input: {
  runId: string;
  confirm: true;
}) {
  return withOwner(async (o) =>
    history.deleteResearchRun(await getDb(), o.ownerId, input),
  );
}

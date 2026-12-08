import "server-only";
import type { LanguageModel } from "ai";
import type { Db } from "../db/client";
import type { MessageMetadataJson } from "../db/schema";
import {
  consumeRateLimit,
  rateLimitMessage,
  type RateAction,
} from "../rate-limit";
import {
  getChatModel,
  ProviderNotConfiguredError,
  providerStatus,
} from "../ai/providers";
import { upsertMessage } from "../repos/conversations";
import { getPersona } from "../repos/personas";
import { decideCall, getCallByApproval, hashArgs } from "../repos/tool-calls";
import { grantOnDecision } from "../repos/session-grants";
import { logError } from "../log";
import { SESSION_READ_GRANT_REVIEWED } from "../mcp/policy";
import { resolveChatModelId, workspaceRow } from "../settings-service";
import type { PersonaUIMessage } from "@/lib/chat/types";
import type { ChatDeps } from "./turn-core";

/**
 * Steps shared by every chat turn before the persona's turn runs (002 research R4):
 * resolve the model, charge the reply allowance, and verify and record approval
 * decisions. Moved unchanged from `runChatTurn` so direct chat, scheduled runs and room
 * member turns apply exactly the same checks.
 */
export type TurnError = {
  ok: false;
  status: number;
  code: string;
  message?: string;
  retryAfterSeconds?: number;
};

export const turnError = (status: number, code: string, message?: string) =>
  ({ ok: false, status, code, message }) as const;

type ToolPart = Extract<
  PersonaUIMessage["parts"][number],
  { type: "dynamic-tool" }
>;

type Persona = NonNullable<Awaited<ReturnType<typeof getPersona>>>;

/** Step 3: persona → workspace (Settings) → deployment default (001 T105, FR-030). */
export async function resolveTurnModel(
  deps: ChatDeps,
  persona: Persona,
): Promise<{ ok: true; model: LanguageModel; modelId: string } | TurnError> {
  const { db, ownerId } = deps;
  const modelId =
    deps.modelId ??
    resolveChatModelId(
      persona.chatModel,
      (await workspaceRow(db, ownerId))?.defaultChatModel,
    );
  let model: LanguageModel;
  try {
    if (!deps.model && providerStatus().chatProvider === "missing")
      throw new ProviderNotConfiguredError();
    model = deps.model ?? (await getChatModel(modelId));
  } catch (e) {
    if (e instanceof ProviderNotConfiguredError)
      return turnError(424, "provider_not_configured", e.message);
    throw e;
  }
  return { ok: true, model, modelId };
}

/** 009 U4: the per-owner reply limit, before anything is written or the model is called. */
export async function chargeReply(
  db: Db,
  ownerId: string,
  rateAction: RateAction | null,
): Promise<TurnError | null> {
  if (rateAction) {
    const limited = await consumeRateLimit(db, ownerId, rateAction);
    if (!limited.ok)
      return {
        ok: false,
        status: 429,
        code: "rate_limited",
        message: rateLimitMessage(rateAction, limited.retryAfterSeconds),
        retryAfterSeconds: limited.retryAfterSeconds,
      };
  }
  return null;
}

/**
 * Step 2b: verify every approval decision before recording any (FR-022, FR-023), then
 * record them and the updated message. The decision is durable even if the model call
 * after it fails.
 */
export async function recordApprovals(
  db: Db,
  ownerId: string,
  input: {
    conversationId: string;
    personaId: string;
    last: PersonaUIMessage;
    approvals: {
      approvalId: string;
      approved: boolean;
      reason?: string;
      grant?: boolean;
    }[];
    /**
     * 027: where a grant the owner chooses lives. Unset (a turn without session grants), a
     * requested grant is never made and the card stays a plain approval.
     */
    grants?: { roomRunId: string | null };
  },
): Promise<{ ok: true; updated: PersonaUIMessage } | TurnError> {
  const { conversationId, personaId, last, approvals } = input;
  if (approvals.some((a) => a.grant && !a.approved))
    return turnError(400, "invalid_input", "A grant needs an approval");
  const decisions = new Map(approvals.map((a) => [a.approvalId, a]));
  if (decisions.size !== approvals.length)
    return turnError(400, "invalid_input", "Each approval may appear once");
  // Each card is decided on its own, but the reply continues once all are answered.
  const pendingIds = last.parts.flatMap((p) =>
    p.type === "dynamic-tool" && p.state === "approval-requested"
      ? [p.approval.id]
      : [],
  );
  if (pendingIds.some((id) => !decisions.has(id)))
    return turnError(
      400,
      "invalid_input",
      "Answer every pending approval in this reply",
    );
  const rows = new Map<
    string,
    NonNullable<Awaited<ReturnType<typeof getCallByApproval>>>
  >();
  for (const [approvalId] of decisions) {
    const part = last.parts.find(
      (p): p is ToolPart =>
        p.type === "dynamic-tool" &&
        p.state === "approval-requested" &&
        p.approval.id === approvalId,
    );
    const row = await getCallByApproval(db, ownerId, approvalId);
    if (
      !part ||
      !row ||
      row.conversationId !== conversationId ||
      row.status !== "pending" ||
      row.argsHash !== hashArgs(part.input)
    )
      return turnError(409, "conflict", "This approval is no longer pending");
    rows.set(approvalId, row);
  }
  const decidedAt = new Date().toISOString();
  const granted = new Map<string, boolean>();
  for (const a of decisions.values()) {
    const row = rows.get(a.approvalId)!;
    const part = last.parts.find(
      (p): p is ToolPart =>
        p.type === "dynamic-tool" &&
        p.state === "approval-requested" &&
        p.approval.id === a.approvalId,
    )!;
    // 027 (contract "Granting"): the card and its grant are decided in one transaction;
    // a grant that fails any check leaves the card a plain approval.
    const decided = await db.transaction(async (t) => {
      const tx = t as unknown as Db;
      const d = await decideCall(tx, ownerId, {
        conversationId: conversationId,
        approvalId: a.approvalId,
        approved: a.approved,
      });
      if (!d || !a.grant) return d;
      let made = false;
      // An early card stays one: the reason the server recorded on the stored card holds,
      // even if the session it was judged against has since ended (contract "Granting").
      const shown = part.approval?.descriptor as
        | { earlyReason?: unknown; grantOffer?: { allowance?: unknown } | null }
        | undefined;
      const early = !!shown?.earlyReason;
      // The figure the card showed; the grant is made only for that (CodeRabbit, #138).
      const offered =
        typeof shown?.grantOffer?.allowance === "number"
          ? shown.grantOffer.allowance
          : null;
      if (input.grants && SESSION_READ_GRANT_REVIEWED && !early)
        try {
          made = await tx.transaction((s) =>
            grantOnDecision(s as unknown as Db, ownerId, {
              reviewed: SESSION_READ_GRANT_REVIEWED,
              conversationId,
              roomRunId: input.grants!.roomRunId,
              personaId: row.personaId,
              toolId: row.toolId,
              callRowId: row.id,
              args: part.input,
              offered,
            }),
          );
        } catch (e) {
          logError("grants.decide", e, { conversationId });
          made = false;
        }
      granted.set(a.approvalId, made);
      return d;
    });
    if (!decided)
      return turnError(409, "conflict", "This approval is no longer pending");
  }
  const parts = last.parts.map((p) => {
    if (
      p.type !== "dynamic-tool" ||
      p.state !== "approval-requested" ||
      !decisions.has(p.approval.id)
    )
      return p;
    const a = decisions.get(p.approval.id)!;
    return {
      ...p,
      state: "approval-responded" as const,
      approval: {
        id: p.approval.id,
        approved: a.approved,
        ...(a.reason ? { reason: a.reason } : {}),
        descriptor: {
          ...((p.approval.descriptor as object | undefined) ?? {}),
          decidedAt,
          decidedBy: "you",
          ...(a.grant
            ? {
                grant: granted.get(p.approval.id)
                  ? ("made" as const)
                  : ("not_made" as const),
              }
            : {}),
        },
      },
    } satisfies ToolPart;
  });
  const updated: PersonaUIMessage = { ...last, parts };
  // The decision is durable even if the model call below fails.
  await upsertMessage(db, ownerId, conversationId, {
    id: updated.id,
    role: "assistant",
    parts: updated.parts,
    metadata: updated.metadata as MessageMetadataJson,
    authorPersonaId: personaId,
  });
  return { ok: true, updated };
}

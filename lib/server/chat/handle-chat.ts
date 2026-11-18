import "server-only";
import {
  consumeRateLimit,
  rateLimitMessage,
  type RateAction,
} from "../rate-limit";
import {
  createUIMessageStreamResponse,
  generateId,
  validateUIMessages,
  type LanguageModel,
} from "ai";
import { z } from "zod";
import type { MessageMetadataJson } from "../db/schema";
import {
  getChatModel,
  ProviderNotConfiguredError,
  providerStatus,
} from "../ai/providers";
import {
  getConversation,
  listMessages,
  titleFromFirstMessage,
  upsertMessage,
} from "../repos/conversations";
import { getPersona } from "../repos/personas";
import { decideCall, getCallByApproval, hashArgs } from "../repos/tool-calls";
import {
  dataSchemas,
  metadataSchema,
  type PersonaMessageMetadata,
  type PersonaUIMessage,
} from "@/lib/chat/types";
import { resolveChatModelId, workspaceRow } from "../settings-service";
import {
  runPersonaTurn,
  type ChatDeps,
  type PersonaTurnResult,
} from "./turn-core";

/**
 * POST /api/chat pipeline (T057, T083; contracts/chat-stream.md steps 1–10).
 *
 * Tools (R3, roadmap C-11): only enabled read tools are given to the model, and every
 * call stops at an approval request. The client answers with `approvals`; the server
 * checks each one against its pending `tool_calls` row (owner, conversation, args hash),
 * records the decision, then continues the same assistant message. Approved calls run
 * at most once (claim in `./tools.ts`); declined calls never run.
 *
 * Memory (R4, roadmap C-12): the internal `propose_memory` tool is always offered. It
 * runs without a tool card and only writes a `proposed` row; the client gets a
 * `data-memory-proposal` card, and nothing is remembered until the owner accepts it.
 * Only accepted private memories of this persona reach the instructions.
 */
const requestSchema = z.object({
  conversationId: z.string().min(1),
  personaId: z.string().min(1),
  message: z
    .object({
      id: z.string().min(1).max(100),
      role: z.literal("user"),
      parts: z
        .array(z.object({ type: z.literal("text"), text: z.string() }))
        .min(1),
    })
    .optional(),
  approvals: z
    .array(
      z.object({
        approvalId: z.string().min(1).max(200),
        approved: z.boolean(),
        reason: z.string().max(500).optional(),
      }),
    )
    .min(1)
    .max(10)
    .optional(),
});

const err = (status: number, code: string, message?: string) =>
  Response.json({ error: { code, message } }, { status });

export type ChatTurnInput = z.infer<typeof requestSchema>;

/**
 * 012 R10: a chat turn without an HTTP request, for scheduled runs.
 * - `trigger: "schedule"` marks the user message as a scheduled run's instructions.
 * - `rateAction`: the allowance this turn uses. A chat reply is the default; null for a
 *   scheduled run, which is charged once, when it is claimed.
 */
export type ChatTurnOptions = {
  signal: AbortSignal;
  trigger?: "schedule";
  rateAction?: RateAction | null;
};

export type ChatTurnResult =
  | {
      ok: false;
      status: number;
      code: string;
      message?: string;
      retryAfterSeconds?: number;
    }
  /** `done` resolves once the reply has been saved (and its run, if any, settled). */
  | PersonaTurnResult;

const turnError = (status: number, code: string, message?: string) =>
  ({ ok: false, status, code, message }) as const;

export type { ChatDeps };

type ToolPart = Extract<
  PersonaUIMessage["parts"][number],
  { type: "dynamic-tool" }
>;

function userMeta(trigger?: "schedule"): PersonaMessageMetadata {
  return {
    grounded: false,
    invalidMarkers: [],
    model: "",
    status: "complete",
    createdAt: new Date().toISOString(),
    ...(trigger ? { trigger } : {}),
  };
}

const textOf = (m: PersonaUIMessage | undefined) =>
  (m?.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join("");

/** Parses and validates the request body (shape only; the turn checks the rest). */
export async function parseChatRequest(
  request: Request,
): Promise<
  { ok: true; input: ChatTurnInput } | { ok: false; response: Response }
> {
  try {
    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success)
      return {
        ok: false,
        response: err(400, "invalid_input", "Invalid chat request"),
      };
    return { ok: true, input: parsed.data };
  } catch {
    return { ok: false, response: err(400, "invalid_input", "Invalid JSON") };
  }
}

export async function handleChat(
  request: Request,
  deps: ChatDeps,
): Promise<Response> {
  const parsed = await parseChatRequest(request);
  if (!parsed.ok) return parsed.response;
  const r = await runChatTurn(deps, parsed.input, { signal: request.signal });
  if (!r.ok)
    return r.retryAfterSeconds === undefined
      ? err(r.status, r.code, r.message)
      : Response.json(
          { error: { code: r.code, message: r.message } },
          {
            status: r.status,
            headers: { "retry-after": String(r.retryAfterSeconds) },
          },
        );
  // 10.
  return createUIMessageStreamResponse({ stream: r.stream });
}

export async function runChatTurn(
  deps: ChatDeps,
  body: ChatTurnInput,
  opts: ChatTurnOptions,
): Promise<ChatTurnResult> {
  const { db, ownerId } = deps;
  if (!!body.message === !!body.approvals)
    return turnError(
      400,
      "invalid_input",
      "Send exactly one of message or approvals",
    );
  const text = body.message
    ? body.message.parts.map((p) => p.text).join("")
    : "";
  if (body.message && !text.trim())
    return turnError(400, "invalid_input", "Message is empty");
  if (text.length > 8000)
    return turnError(
      400,
      "invalid_input",
      "Message is longer than 8,000 characters",
    );

  // 1. Owner-scoped conversation and persona.
  const conversation = await getConversation(db, ownerId, body.conversationId);
  if (
    !conversation ||
    conversation.kind !== "direct" ||
    conversation.personaId !== body.personaId
  )
    return turnError(404, "not_found");
  const persona = await getPersona(db, ownerId, body.personaId);
  if (!persona) return turnError(404, "not_found");

  // 3. Provider check before anything is written.
  // Persona → workspace (Settings) → deployment default (001 T105, FR-030).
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

  // 009 U4: per-owner reply limit, before anything is written or the model is called.
  const rateAction =
    opts.rateAction === undefined ? "chat_reply" : opts.rateAction;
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

  // 2. History from the database, validated.
  const rows = await listMessages(db, ownerId, conversation.id);
  const stored: PersonaUIMessage[] = !rows.length
    ? []
    : await validateUIMessages<PersonaUIMessage>({
        messages: rows.map((r) => ({
          id: r.id,
          role: r.role,
          parts: r.parts,
          ...(r.metadata ? { metadata: r.metadata } : {}),
        })),
        dataSchemas,
        metadataSchema,
      });

  let history: PersonaUIMessage[];
  let assistantId: string;
  let resuming = false;
  let question: string;
  let originMessageId: string | null;

  if (body.message) {
    // 2a. A new user message.
    const userMessage: PersonaUIMessage = {
      id: body.message.id,
      role: "user",
      parts: [{ type: "text", text }],
      metadata: userMeta(opts.trigger),
    };
    if (rows.some((r) => r.id === userMessage.id))
      return turnError(409, "conflict", "Message already sent");
    history = [...stored, userMessage];
    await upsertMessage(db, ownerId, conversation.id, {
      id: userMessage.id,
      role: "user",
      parts: userMessage.parts,
      metadata: userMessage.metadata as MessageMetadataJson,
    });
    if (!rows.length)
      await titleFromFirstMessage(db, ownerId, conversation.id, text);
    assistantId = generateId();
    question = text;
    originMessageId = userMessage.id;
  } else {
    // 2b. Approval responses: verify every one before recording any (FR-022, FR-023).
    const last = stored.at(-1);
    if (!last || last.role !== "assistant")
      return turnError(409, "conflict", "Nothing is waiting for approval");
    const decisions = new Map(body.approvals!.map((a) => [a.approvalId, a]));
    if (decisions.size !== body.approvals!.length)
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
        row.conversationId !== conversation.id ||
        row.status !== "pending" ||
        row.argsHash !== hashArgs(part.input)
      )
        return turnError(409, "conflict", "This approval is no longer pending");
    }
    const decidedAt = new Date().toISOString();
    for (const a of decisions.values()) {
      const decided = await decideCall(db, ownerId, {
        conversationId: conversation.id,
        approvalId: a.approvalId,
        approved: a.approved,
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
          },
        },
      } satisfies ToolPart;
    });
    const updated: PersonaUIMessage = { ...last, parts };
    // The decision is durable even if the model call below fails.
    await upsertMessage(db, ownerId, conversation.id, {
      id: updated.id,
      role: "assistant",
      parts: updated.parts,
      metadata: updated.metadata as MessageMetadataJson,
      authorPersonaId: persona.id,
    });
    history = [...stored.slice(0, -1), updated];
    assistantId = updated.id;
    resuming = true;
    const lastUser = stored.findLast((m) => m.role === "user");
    question = textOf(lastUser);
    originMessageId = lastUser?.id ?? null;
  }

  // 4–9. The persona's turn: retrieve, tools, instructions, stream, persist (002 R4).
  return runPersonaTurn(deps, {
    persona,
    conversation,
    model,
    modelId,
    history,
    assistantId,
    resuming,
    question,
    originMessageId,
    signal: opts.signal,
  });
}

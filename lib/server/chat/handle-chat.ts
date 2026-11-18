import "server-only";
import { logError } from "../log";
import {
  consumeRateLimit,
  rateLimitMessage,
  type RateAction,
} from "../rate-limit";
import { settleRunForConversation } from "../schedules/settle";
import { scheduledRunContext } from "../schedules/context";
import { createRunNotesTool } from "../ai/run-notes-tool";
import { createScheduleProposalTool } from "../schedules/proposals";
import { createDriveProposalTool } from "../drive/propose-tool";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  isStepCount,
  streamText,
  validateUIMessages,
  type LanguageModel,
} from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import type { MessageMetadataJson } from "../db/schema";
import { normalizeMarkers } from "@/lib/chat/markers";
import { toUsageMetadata } from "@/lib/chat/usage";
import { buildCitations } from "../ai/citations";
import { buildInstructions } from "../ai/instructions";
import {
  getChatModel,
  isMockProvider,
  ProviderNotConfiguredError,
  providerStatus,
} from "../ai/providers";
import { retrieve } from "../ai/retrieval";
import { insertCitations } from "../repos/citations";
import {
  getConversation,
  listMessages,
  titleFromFirstMessage,
  upsertMessage,
} from "../repos/conversations";
import { getPersona } from "../repos/personas";
import { acceptedMemoryTexts } from "../repos/memory";
import { createMemoryTool } from "../ai/memory-tool";
import { chatApprovalFor } from "../mcp/policy";
import {
  decideCall,
  getCallByApproval,
  hashArgs,
  insertPendingCall,
} from "../repos/tool-calls";
import { loadChatTools, ToolCallError, type ChatTools } from "./tools";
import {
  dataSchemas,
  metadataSchema,
  type PersonaMessageMetadata,
  type PersonaUIMessage,
} from "@/lib/chat/types";
import { resolveChatModelId, workspaceRow } from "../settings-service";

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

type TurnStream = ReturnType<typeof createUIMessageStream<PersonaUIMessage>>;

export type ChatTurnResult =
  | {
      ok: false;
      status: number;
      code: string;
      message?: string;
      retryAfterSeconds?: number;
    }
  /** `done` resolves once the reply has been saved (and its run, if any, settled). */
  | { ok: true; stream: TurnStream; done: Promise<void> };

const turnError = (status: number, code: string, message?: string) =>
  ({ ok: false, status, code, message }) as const;

export type ChatDeps = {
  db: Db;
  ownerId: string;
  /** Overrides model resolution (tests). */
  model?: LanguageModel;
  modelId?: string;
  embed?: (q: string) => Promise<number[] | null>;
};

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
  const authorPersonaId = persona.id;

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

  // 4–6. Retrieve, tools, then instructions.
  const retrieval = await retrieve(db, ownerId, persona.id, question, {
    embed: deps.embed,
  });
  let chatTools: ChatTools;
  try {
    chatTools = await loadChatTools(db, ownerId, {
      personaId: persona.id,
      personaName: persona.name,
      conversationId: conversation.id,
      messageId: assistantId,
    });
  } catch (e) {
    logError("chat.tools", e, { conversationId: conversation.id });
    chatTools = {
      tools: {},
      entries: new Map(),
      sourceErrors: [],
      executed: [],
      labels: new Map(),
      toolApproval: ({ toolCall }) =>
        chatApprovalFor(toolCall.toolName, undefined),
      descriptor: () => undefined,
      close: async () => {},
    };
  }
  const hasTools = Object.keys(chatTools.tools).length > 0;
  const memory = await createMemoryTool(db, ownerId, {
    personaId: persona.id,
    originMessageId,
    // 009 I5: a proposal records whether it came from the user, a passage or a tool.
    origins: () => ({
      message: question,
      passages: retrieval.passages.map((p) => ({
        title: p.sourceTitle,
        text: p.text,
      })),
      toolResults: chatTools.executed.map((t) => ({
        label: `${t.label} · ${t.sourceTitle}`,
        text: t.text,
      })),
    }),
  });
  // Citation labels by call order in the message being continued.
  if (resuming) {
    let n = 0;
    for (const p of history.at(-1)!.parts)
      if (p.type === "dynamic-tool")
        chatTools.labels.set(p.toolCallId, `T${++n}`);
  }
  // 012 US8: a scheduled run's conversation is told what it is, gets its previous notes,
  // and can record its own. Found from the run row only, never from the request.
  const runContext = await scheduledRunContext(db, ownerId, conversation.id);
  const runNotes = runContext
    ? createRunNotesTool(db, ownerId, runContext.run.id)
    : {};
  // 012 US9: the persona may propose a schedule; only the owner's decision creates one.
  const scheduleProposals = createScheduleProposalTool(db, ownerId, {
    personaId: persona.id,
    conversationId: conversation.id,
    messageId: assistantId,
  });
  // 006 US5-3: the persona may propose a Drive document; only the owner's approval and
  // confirm create one. Offered only when a Drive source can create files.
  const driveProposals = await createDriveProposalTool(db, ownerId, {
    personaId: persona.id,
    messageId: assistantId,
    passages: retrieval.passages,
  });
  const instructions = buildInstructions({
    persona,
    passages: retrieval.passages,
    memories: await acceptedMemoryTexts(db, ownerId, persona.id),
    hasTools,
    unavailableSources: chatTools.sourceErrors.map((s) => s.sourceName),
    scheduledRun: runContext?.block,
  });
  const createdAt = new Date().toISOString();
  const sources = [
    ...new Map(retrieval.passages.map((p) => [p.sourceId, p])).values(),
  ];
  const previous = resuming ? history.at(-1)!.metadata : undefined;

  let finalMeta: PersonaMessageMetadata = {
    grounded: previous?.grounded ?? false,
    invalidMarkers: previous?.invalidMarkers ?? [],
    // The model that actually answered: the test mock replaces any configured model.
    model: !deps.model && isMockProvider() ? "mock" : modelId,
    status: "complete",
    createdAt: previous?.createdAt ?? createdAt,
  };

  // 7. Stream.
  let markDone!: () => void;
  const done = new Promise<void>((resolve) => (markDone = resolve));
  const stream = createUIMessageStream<PersonaUIMessage>({
    originalMessages: history,
    generateId,
    onError: (e) =>
      e instanceof Error && /api key|unauthor/i.test(e.message)
        ? "The model provider rejected the request."
        : "The model could not answer. Try again.",
    execute: async ({ writer }) => {
      try {
        writer.write({ type: "start", messageId: assistantId });
        if (!resuming) {
          for (const s of sources)
            writer.write({
              type: "source-document",
              sourceId: s.sourceId,
              mediaType:
                s.sourceKind === "pdf" ? "application/pdf" : "text/plain",
              title: s.sourceTitle,
            });
          writer.write({
            type: "data-retrieval",
            data: {
              searched: retrieval.searched,
              sources: sources.length,
              mode: retrieval.mode,
            },
          });
        }
        for (const s of chatTools.sourceErrors)
          writer.write({
            type: "data-tool-source-error",
            id: `tool-source-error-${s.sourceName}`,
            data: s,
          });
        const result = streamText({
          model,
          instructions,
          messages: await convertToModelMessages(history),
          tools: {
            ...chatTools.tools,
            ...memory.tools,
            ...runNotes,
            ...scheduleProposals.tools,
            ...driveProposals.tools,
          },
          toolApproval: chatTools.toolApproval,
          stopWhen: isStepCount(5),
          abortSignal: opts.signal,
        });
        let failed = false;
        let answer = "";
        const inputs = new Map<string, { toolName: string; input: unknown }>();
        for await (const raw of result.toUIMessageStream<PersonaUIMessage>({
          sendStart: false,
          sendFinish: false,
          sendReasoning: false,
          onError: (e) => {
            // A failed tool call is shown on its card; the reply itself goes on.
            if (e instanceof ToolCallError) return e.message;
            failed = true;
            return "The model could not answer. Try again.";
          },
        })) {
          let chunk = raw;
          if (chunk.type === "error") failed = true;
          if (chunk.type === "text-delta") answer += chunk.delta;
          if (chunk.type === "tool-input-available")
            inputs.set(chunk.toolCallId, {
              toolName: chunk.toolName,
              input: chunk.input,
            });
          if (chunk.type === "tool-approval-request" && !chunk.isAutomatic) {
            // 9. The pending row exists before the client can answer it.
            const call = inputs.get(chunk.toolCallId);
            const entry = call && chatTools.entries.get(call.toolName);
            if (call && entry) {
              await insertPendingCall(db, ownerId, {
                conversationId: conversation.id,
                messageId: assistantId,
                personaId: persona.id,
                toolId: entry.toolId,
                toolCallId: chunk.toolCallId,
                approvalId: chunk.approvalId,
                args: (call.input ?? {}) as Record<string, unknown>,
              });
              chunk = {
                ...chunk,
                approvalDescriptor: chatTools.descriptor(call.toolName),
              };
            }
          }
          writer.write(chunk);
          // The proposal card follows the tool output that created its row.
          if (chunk.type === "tool-output-available") {
            const proposal = memory.proposals.get(chunk.toolCallId);
            if (proposal)
              writer.write({
                type: "data-memory-proposal",
                id: `memory-${proposal.memoryId}`,
                data: proposal,
              });
            const scheduleProposal = scheduleProposals.proposals.get(
              chunk.toolCallId,
            );
            if (scheduleProposal)
              writer.write({
                type: "data-schedule-proposal",
                id: `schedule-proposal-${scheduleProposal.proposalId}`,
                data: scheduleProposal,
              });
            const driveProposal = driveProposals.proposals.get(
              chunk.toolCallId,
            );
            if (driveProposal)
              writer.write({
                type: "data-drive-document-proposal",
                id: `drive-document-proposal-${driveProposal.creationId}`,
                data: driveProposal,
              });
          }
        }
        const aborted = opts.signal.aborted;
        answer = aborted || failed ? "" : normalizeMarkers(answer);
        // 8. Citations: passages [n] and tool results [Tn] from this request.
        const built = buildCitations(
          answer,
          retrieval.passages,
          undefined,
          chatTools.executed,
        );
        const usage = await Promise.resolve(result.usage).catch(
          () => undefined,
        );
        finalMeta = {
          ...finalMeta,
          grounded: finalMeta.grounded || built.grounded,
          invalidMarkers: [
            ...finalMeta.invalidMarkers,
            ...built.invalidMarkers,
          ],
          status: aborted ? "stopped" : failed ? "failed" : "complete",
        };
        const usageMeta = toUsageMetadata(usage);
        if (usageMeta) finalMeta.usage = usageMeta;
        if (built.citations.length) {
          // The message row must exist before citations reference it.
          await upsertMessage(db, ownerId, conversation.id, {
            id: assistantId,
            role: "assistant",
            parts: [
              ...(resuming ? history.at(-1)!.parts : []),
              { type: "text", text: answer },
            ],
            metadata: finalMeta,
            authorPersonaId: persona.id,
          });
          await insertCitations(db, ownerId, assistantId, built.citations);
          for (const c of built.citations) {
            const { chunkId: _chunk, ...data } = c;
            writer.write({
              type: "data-citation",
              id: `cit-${c.citationId}`,
              data,
            });
          }
        }
        writer.write({ type: "message-metadata", messageMetadata: finalMeta });
        writer.write({ type: "finish" });
      } finally {
        await chatTools.close();
      }
    },
    // 9. Persist the response message (also on abort, as `stopped`).
    onEnd: async ({ responseMessage, isAborted }) => {
      try {
        await persist(responseMessage, isAborted);
        // 012: when the owner answers a scheduled run's card later, the resumed turn
        // finishes (or keeps waiting for) that run, and only that run.
        if (resuming)
          await settleRunForConversation(
            db,
            ownerId,
            conversation.id,
            new Date(),
          ).catch((e) =>
            logError("chat.settle", e, { conversationId: conversation.id }),
          );
      } finally {
        markDone();
      }
    },
  });
  return { ok: true, stream, done };

  async function persist(
    responseMessage: PersonaUIMessage,
    isAborted: boolean,
  ) {
    const metadata: PersonaMessageMetadata = {
      ...finalMeta,
      ...(responseMessage.metadata ?? {}),
      ...(isAborted ? { status: "stopped" as const } : {}),
    };
    const parts = responseMessage.parts
      .filter((p) => p.type !== "reasoning")
      .map((p) =>
        p.type === "text" ? { ...p, text: normalizeMarkers(p.text) } : p,
      );
    await upsertMessage(db, ownerId, conversation.id, {
      id: responseMessage.id || assistantId,
      role: "assistant",
      parts,
      metadata,
      authorPersonaId,
    }).catch((e) =>
      logError("chat.persist", e, { conversationId: conversation.id }),
    );
  }
}

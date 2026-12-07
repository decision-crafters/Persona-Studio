import "server-only";
import {
  splitHeaders,
  withoutStrayHeaders,
  type SplitReply,
  type UptakeHeader,
  type UptakeNote,
} from "@/lib/chat/uptake-header";
import { logError, logWarn } from "../log";
import { stopReasonOf } from "@/lib/chat/stop-reason";
import { asksSomething, saysNotCovered } from "../ai/refusal";
import { settleRunForConversation } from "../schedules/settle";
import { scheduledRunContext } from "../schedules/context";
import { createRunNotesTool } from "../ai/run-notes-tool";
import { createScheduleProposalTool } from "../schedules/proposals";
import { createDriveProposalTool } from "../drive/propose-tool";
import { createArtifactProposalTools } from "../artifacts/propose-tool";
import {
  convertToModelMessages,
  createUIMessageStream,
  generateId,
  isStepCount,
  streamText,
  type LanguageModel,
  type ToolSet,
} from "ai";
import type { Db } from "../db/client";
import { normalizeMarkers } from "@/lib/chat/markers";
import { toUsageMetadata } from "@/lib/chat/usage";
import { buildCitations } from "../ai/citations";
import { buildInstructions } from "../ai/instructions";
import { isMockProvider } from "../ai/providers";
import { retrieve } from "../ai/retrieval";
import { insertCitations } from "../repos/citations";
import { getConversation, upsertMessage } from "../repos/conversations";
import { getPersona } from "../repos/personas";
import { acceptedMemoryTexts } from "../repos/memory";
import { createMemoryTool } from "../ai/memory-tool";
import { chatApprovalFor, type RoomContext } from "../mcp/policy";
import { earlierResults } from "./earlier-results";
import {
  insertPendingCall,
  listCalls,
  toolCallRowId,
} from "../repos/tool-calls";
import { loadChatTools, ToolCallError, type ChatTools } from "./tools";
import type {
  PersonaMessageMetadata,
  PersonaUIMessage,
} from "@/lib/chat/types";
import {
  dropsReplayedReasoning,
  withoutReasoning,
} from "../ai/reasoning-replay";

/**
 * One persona's turn in a conversation (002 research R4): steps 4–9 of the chat pipeline,
 * extracted from `runChatTurn` without change. The caller has already scoped the
 * conversation and persona, resolved the model, charged the rate limit, and built the
 * history (a new user message, or an assistant message whose approvals were just
 * recorded). This retrieves the persona's own knowledge, loads its tools and proposal
 * tools, builds its instructions, streams one assistant message and persists it.
 *
 * Direct chat and scheduled runs reach it through `runChatTurn`; room member turns (002)
 * will call it with a room's history view.
 */
export type ChatDeps = {
  db: Db;
  ownerId: string;
  /** Overrides model resolution (tests). */
  model?: LanguageModel;
  modelId?: string;
  embed?: (q: string) => Promise<number[] | null>;
};

export type TurnStream = ReturnType<
  typeof createUIMessageStream<PersonaUIMessage>
>;

/** `done` resolves once the reply has been saved (and its run, if any, settled). */
export type PersonaTurnResult = {
  ok: true;
  stream: TurnStream;
  done: Promise<void>;
};

export type PersonaTurnInput = {
  persona: NonNullable<Awaited<ReturnType<typeof getPersona>>>;
  conversation: NonNullable<Awaited<ReturnType<typeof getConversation>>>;
  model: LanguageModel;
  modelId: string;
  /** The UI history: the model's input and the stream's original messages. */
  history: PersonaUIMessage[];
  assistantId: string;
  /** True when continuing an assistant message after its approvals were recorded. */
  resuming: boolean;
  /** The question retrieval searches for. */
  question: string;
  /** The user message a memory proposal comes from. */
  originMessageId: string | null;
  signal: AbortSignal;
  /**
   * 002: what the model sees, when it differs from `history` (a room member's view,
   * research R4). Direct chat leaves it unset: the model sees `history`.
   */
  modelHistory?: PersonaUIMessage[];
  /** 021: added to the model's last message when no passage covers the question. */
  whenUncovered?: string;
  /** 002: stored on the reply (its room round and turn). */
  extraMetadata?: Pick<
    PersonaMessageMetadata,
    "roomRoundId" | "roomTurn" | "restatementsShown"
  >;
  /**
   * 021 D2: splits a header off the reply's text parts before citations, the refusal
   * check and saving. Only a room turn in a round with uptake on sets it.
   */
  splitHeader?: typeof splitHeaders;
  /** 021: checks the header once the reply is finished. Set with `splitHeader`. */
  checkUptake?: (
    header: UptakeHeader | null,
    reply: { prose: string; hasSupport: boolean },
  ) => {
    uptake: PersonaMessageMetadata["uptake"] | null;
    corrections: { messageId: string; text: string }[];
    unread: string[] | "all";
    notes: UptakeNote[];
  };
  /** 003: built-in tools for this turn only (the facilitator's `report_goal_met`). */
  extraTools?: ToolSet;
  /** 022: a room turn's context for read tools without a card (`runRoomTurn` only). */
  roomContext?: RoomContext;
  /** 027: this turn may use the owner's session grants (direct chat only in PR2a). */
  sessionGrants?: { roomRunId: string | null };
  /**
   * #83: a stopped reply records and logs why (room turns). Direct chat leaves it unset:
   * there the owner's own Stop also stops a reply.
   */
  describeStop?: boolean;
};

const UPTAKE_RAW_MAX = 6000;

const textParts = (parts: PersonaUIMessage["parts"]) =>
  parts.flatMap((p) => (p.type === "text" ? [p.text] : []));

/**
 * The messages with `note` at the end of the last one, when it is the user's. In a resumed
 * reply it is the member's own, which is never added to.
 */
function withNote(list: PersonaUIMessage[], note: string): PersonaUIMessage[] {
  const last = list.at(-1);
  if (last?.role !== "user") return list;
  return [
    ...list.slice(0, -1),
    { ...last, parts: [...last.parts, { type: "text", text: `\n\n${note}` }] },
  ];
}

const hasToolResult = (parts: PersonaUIMessage["parts"]) =>
  parts.some(
    (p) => p.type === "dynamic-tool" && p.state === "output-available",
  );

const headerWasRead = (m: PersonaMessageMetadata | undefined) =>
  !!(m?.uptake || m?.uptakeRaw);

/** 021 D4: what a reply resumed after an approval keeps from before it. */
function uptakeMetadata(
  m: PersonaMessageMetadata | undefined,
): Partial<PersonaMessageMetadata> {
  if (!m) return {};
  const { uptake, uptakeRaw, uptakeNotes } = m;
  const { restatementsShown, corrections, correctionsUnread } = m;
  return Object.fromEntries(
    Object.entries({
      uptake,
      uptakeRaw,
      uptakeNotes,
      restatementsShown,
      corrections,
      correctionsUnread,
    }).filter(([, v]) => v !== undefined),
  );
}

export async function runPersonaTurn(
  deps: ChatDeps,
  input: PersonaTurnInput,
): Promise<PersonaTurnResult> {
  const { db, ownerId } = deps;
  const {
    persona,
    conversation,
    model,
    modelId,
    history,
    assistantId,
    resuming,
    question,
    originMessageId,
  } = input;
  const authorPersonaId = persona.id;
  const opts = { signal: input.signal };
  const startedAt = Date.now();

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
      ...(input.roomContext ? { room: input.roomContext } : {}),
      ...(input.sessionGrants ? { sessionGrants: input.sessionGrants } : {}),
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
      cardDescriptor: async () => undefined,
      sessionDecided: new Set(),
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
  // What this reply looked up before its approval stays citable, with the same labels.
  if (resuming) {
    const earlier = earlierResults(
      history.at(-1)!.parts,
      await listCalls(db, ownerId, conversation.id),
      {
        rowId: (call) => toolCallRowId(conversation.id, call),
        messageId: assistantId,
        personaId: persona.id,
      },
    );
    for (const [call, label] of earlier.labels)
      chatTools.labels.set(call, label);
    chatTools.executed.push(...earlier.executed);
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
  // 011 US2: persona artifact writes wait on a proposal card. Off until the Q14 gate.
  const artifactProposals = await createArtifactProposalTools(db, ownerId, {
    personaId: persona.id,
    conversationId: conversation.id,
    messageId: assistantId,
    passages: retrieval.passages,
    toolResults: () => chatTools.executed,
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
    ...(input.splitHeader ? uptakeMetadata(previous) : {}),
    ...input.extraMetadata,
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
          messages: await convertToModelMessages(
            input.whenUncovered && !retrieval.passages.length
              ? withNote(input.modelHistory ?? history, input.whenUncovered)
              : (input.modelHistory ?? history),
          ),
          tools: {
            ...chatTools.tools,
            ...memory.tools,
            ...runNotes,
            ...scheduleProposals.tools,
            ...driveProposals.tools,
            ...artifactProposals.tools,
            ...input.extraTools,
          },
          toolApproval: chatTools.toolApproval,
          stopWhen: isStepCount(5),
          // #222: some OpenAI-compatible endpoints reject replayed reasoning.
          prepareStep: dropsReplayedReasoning(model)
            ? ({ messages }) => ({ messages: withoutReasoning(messages) })
            : undefined,
          abortSignal: opts.signal,
        });
        let failed = false;
        let answer = "";
        // 021: the reply's text parts, never joined before its header is read.
        const texts: string[] = [];
        let waiting = false;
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
          if (chunk.type === "text-start") texts.push("");
          if (chunk.type === "text-delta") {
            answer += chunk.delta;
            texts[Math.max(texts.length - 1, 0)] =
              (texts.at(-1) ?? "") + chunk.delta;
          }
          if (chunk.type === "tool-input-available")
            inputs.set(chunk.toolCallId, {
              toolName: chunk.toolName,
              input: chunk.input,
            });
          if (chunk.type === "tool-approval-request" && !chunk.isAutomatic) {
            waiting = true;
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
                approvalDescriptor: await chatTools.cardDescriptor(
                  call.toolName,
                  call.input,
                ),
              };
            }
          }
          // 027 T021 (research R8): a call a session grant approved carries its real
          // descriptor, so it never falls back to "write" (#118).
          if (
            chunk.type === "tool-approval-request" &&
            chunk.isAutomatic &&
            chatTools.sessionDecided.has(chunk.toolCallId)
          ) {
            const call = inputs.get(chunk.toolCallId);
            const d = call && chatTools.descriptor(call.toolName);
            if (d)
              chunk = {
                ...chunk,
                approvalDescriptor: { ...d, decidedBy: "session" },
              };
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
            const artifactProposal = artifactProposals.proposals.get(
              chunk.toolCallId,
            );
            if (artifactProposal)
              writer.write({
                type: "data-artifact-proposal",
                id: `artifact-proposal-${artifactProposal.proposalId}`,
                data: artifactProposal,
              });
          }
        }
        const aborted = opts.signal.aborted;
        answer = aborted || failed ? "" : normalizeMarkers(answer);
        // What citations are read from: the answer, less any header (021 D2).
        let citable = answer;
        let split: SplitReply | null = null;
        if (input.splitHeader && !aborted && !failed) {
          split = input.splitHeader(texts, {
            alreadyRead: headerWasRead(previous),
          });
          answer = normalizeMarkers(split.parts.join("\n\n"));
          citable = normalizeMarkers(
            split.parts.map(withoutStrayHeaders).join("\n\n"),
          );
        }
        // 8. Citations: passages [n] and tool results [Tn] from this request.
        const built = buildCitations(
          citable,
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
        if (split) {
          const earlier = resuming ? textParts(history.at(-1)!.parts) : [];
          const all = [...earlier, ...split.parts];
          if (split.header)
            finalMeta.uptakeRaw = split.header.raw.slice(0, UPTAKE_RAW_MAX);
          // Notes wait for the reply to finish (FR-006).
          if (!waiting) {
            const notes: UptakeNote[] = [];
            // The header may have come before an approval; it is checked now.
            const header =
              split.header ??
              (finalMeta.uptakeRaw && input.splitHeader
                ? input.splitHeader([finalMeta.uptakeRaw]).header
                : null);
            const checked = input.checkUptake?.(header, {
              prose: all.join("\n\n"),
              hasSupport:
                finalMeta.grounded ||
                retrieval.passages.length > 0 ||
                chatTools.executed.length > 0 ||
                (resuming && hasToolResult(history.at(-1)!.parts)),
            });
            notes.push(...(checked?.notes ?? []));
            if (checked?.uptake) finalMeta.uptake = checked.uptake;
            if (checked?.corrections.length)
              finalMeta.corrections = checked.corrections;
            if (checked?.unread.length)
              finalMeta.correctionsUnread = checked.unread;
            if (all.some((t) => withoutStrayHeaders(t) !== t))
              notes.push("stray-header");
            if (split.repeated) notes.push("repeated-header");
            if (headerWasRead(finalMeta) && !all.some((t) => t.trim()))
              notes.push("no-reply-text");
            if (notes.length) finalMeta.uptakeNotes = notes;
          }
        }
        // #18: a reply to a question with nothing from the persona's knowledge must say
        // so. The prompt asks for that; this records whether it did, so the page can mark
        // an answer given anyway. Proposals (a preference, a schedule) aren't refusal cases.
        if (
          finalMeta.status === "complete" &&
          !finalMeta.grounded &&
          answer.trim() &&
          retrieval.passages.length === 0 &&
          chatTools.executed.length === 0 &&
          memory.proposals.size === 0 &&
          scheduleProposals.proposals.size === 0 &&
          driveProposals.proposals.size === 0 &&
          artifactProposals.proposals.size === 0 &&
          asksSomething(question)
        ) {
          finalMeta.refusal = saysNotCovered(answer);
          if (!finalMeta.refusal)
            logWarn(
              "chat.ungrounded_answer",
              "a reply answered without support from the persona's knowledge",
              { conversationId: conversation.id, personaId: persona.id },
            );
        }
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
    const why = isAborted && input.describeStop && stopReasonOf(opts.signal);
    if (why) {
      metadata.stopReason = why;
      // Ids and timings only: never the prompt, the reply or a source.
      logWarn("turn.stopped", "a reply was stopped before it finished", {
        reason: why,
        ms: Date.now() - startedAt,
        model: modelId,
        conversationId: conversation.id,
        personaId: authorPersonaId,
      });
    }
    // Merging keeps what an earlier pass saved; a recorded uptake replaces it.
    if (metadata.uptake) delete metadata.uptakeRaw;
    const kept = responseMessage.parts.filter((p) => p.type !== "reasoning");
    // 021 D4: no header is saved as text, also from a stopped or failed reply. Parts
    // saved before an approval were split then.
    const before =
      input.splitHeader && resuming
        ? textParts(history.at(-1)!.parts).length
        : 0;
    const bodies = input.splitHeader?.(textParts(kept).slice(before), {
      cutOff: metadata.status !== "complete",
    }).parts;
    let t = 0;
    const parts = kept.map((p) => {
      if (p.type !== "text") return p;
      const text = bodies?.[t++ - before] ?? p.text;
      return { ...p, text: normalizeMarkers(text) };
    });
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

import "server-only";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  streamText,
  validateUIMessages,
  type LanguageModel,
} from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import type { MessageMetadataJson } from "../db/schema";
import { normalizeMarkers } from "@/lib/chat/markers";
import { buildCitations } from "../ai/citations";
import { buildInstructions } from "../ai/instructions";
import {
  defaultChatModelId,
  getChatModel,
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
import {
  dataSchemas,
  metadataSchema,
  type PersonaMessageMetadata,
  type PersonaUIMessage,
} from "@/lib/chat/types";

/**
 * POST /api/chat pipeline (T057, contracts/chat-stream.md steps 1–10).
 * Tools, approvals and memory proposals arrive with US3/US4.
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
  approvals: z.array(z.unknown()).optional(),
});

const err = (status: number, code: string, message?: string) =>
  Response.json({ error: { code, message } }, { status });

export type ChatDeps = {
  db: Db;
  ownerId: string;
  /** Overrides model resolution (tests). */
  model?: LanguageModel;
  modelId?: string;
  embed?: (q: string) => Promise<number[] | null>;
};

function userMeta(): PersonaMessageMetadata {
  return {
    grounded: false,
    invalidMarkers: [],
    model: "",
    status: "complete",
    createdAt: new Date().toISOString(),
  };
}

export async function handleChat(
  request: Request,
  deps: ChatDeps,
): Promise<Response> {
  const { db, ownerId } = deps;
  let body: z.infer<typeof requestSchema>;
  try {
    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success)
      return err(400, "invalid_input", "Invalid chat request");
    body = parsed.data;
  } catch {
    return err(400, "invalid_input", "Invalid JSON");
  }
  if (!!body.message === !!body.approvals)
    return err(
      400,
      "invalid_input",
      "Send exactly one of message or approvals",
    );
  if (body.approvals)
    return err(400, "invalid_input", "Tool approvals are not available yet");
  const text = body.message!.parts.map((p) => p.text).join("");
  if (!text.trim()) return err(400, "invalid_input", "Message is empty");
  if (text.length > 8000)
    return err(400, "invalid_input", "Message is longer than 8,000 characters");

  // 1. Owner-scoped conversation and persona.
  const conversation = await getConversation(db, ownerId, body.conversationId);
  if (
    !conversation ||
    conversation.kind !== "direct" ||
    conversation.personaId !== body.personaId
  )
    return err(404, "not_found");
  const persona = await getPersona(db, ownerId, body.personaId);
  if (!persona) return err(404, "not_found");

  // 3. Provider check before anything is written.
  const modelId = deps.modelId ?? persona.chatModel ?? defaultChatModelId();
  let model: LanguageModel;
  try {
    if (!deps.model && providerStatus().chatProvider === "missing")
      throw new ProviderNotConfiguredError();
    model = deps.model ?? getChatModel(modelId);
  } catch (e) {
    if (e instanceof ProviderNotConfiguredError)
      return err(424, "provider_not_configured", e.message);
    throw e;
  }

  // 2. History from the database, validated, plus the new user message.
  const rows = await listMessages(db, ownerId, conversation.id);
  const userMessage: PersonaUIMessage = {
    id: body.message!.id,
    role: "user",
    parts: [{ type: "text", text }],
    metadata: userMeta(),
  };
  if (rows.some((r) => r.id === userMessage.id))
    return err(409, "conflict", "Message already sent");
  const history = await validateUIMessages<PersonaUIMessage>({
    messages: [
      ...rows.map((r) => ({
        id: r.id,
        role: r.role,
        parts: r.parts,
        ...(r.metadata ? { metadata: r.metadata } : {}),
      })),
      userMessage,
    ],
    dataSchemas,
    metadataSchema,
  });
  await upsertMessage(db, ownerId, conversation.id, {
    id: userMessage.id,
    role: "user",
    parts: userMessage.parts,
    metadata: userMessage.metadata as MessageMetadataJson,
  });
  if (!rows.length)
    await titleFromFirstMessage(db, ownerId, conversation.id, text);

  // 4–5. Retrieve, then build instructions.
  const retrieval = await retrieve(db, ownerId, persona.id, text, {
    embed: deps.embed,
  });
  const instructions = buildInstructions({
    persona,
    passages: retrieval.passages,
  });
  const assistantId = generateId();
  const createdAt = new Date().toISOString();
  const sources = [
    ...new Map(retrieval.passages.map((p) => [p.sourceId, p])).values(),
  ];

  let finalMeta: PersonaMessageMetadata = {
    grounded: false,
    invalidMarkers: [],
    model: modelId,
    status: "complete",
    createdAt,
  };

  // 7. Stream.
  const stream = createUIMessageStream<PersonaUIMessage>({
    originalMessages: history,
    generateId,
    onError: (e) =>
      e instanceof Error && /api key|unauthor/i.test(e.message)
        ? "The model provider rejected the request."
        : "The model could not answer. Try again.",
    execute: async ({ writer }) => {
      writer.write({ type: "start", messageId: assistantId });
      for (const s of sources)
        writer.write({
          type: "source-document",
          sourceId: s.sourceId,
          mediaType: s.sourceKind === "pdf" ? "application/pdf" : "text/plain",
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
      const result = streamText({
        model,
        instructions,
        messages: await convertToModelMessages(history),
        abortSignal: request.signal,
      });
      let failed = false;
      for await (const chunk of result.toUIMessageStream<PersonaUIMessage>({
        sendStart: false,
        sendFinish: false,
        sendReasoning: false,
        onError: () => {
          failed = true;
          return "The model could not answer. Try again.";
        },
      })) {
        if (chunk.type === "error") failed = true;
        writer.write(chunk);
      }
      const aborted = request.signal.aborted;
      let answer = "";
      try {
        answer = aborted || failed ? "" : normalizeMarkers(await result.text);
      } catch {
        failed = true;
      }
      // 8. Citations: parse markers, snapshot, then send data-citation parts.
      const built = buildCitations(answer, retrieval.passages);
      const usage = await Promise.resolve(result.usage).catch(() => undefined);
      finalMeta = {
        ...finalMeta,
        grounded: built.grounded,
        invalidMarkers: built.invalidMarkers,
        status: aborted ? "stopped" : failed ? "failed" : "complete",
        usage: usage
          ? {
              inputTokens: usage.inputTokens ?? undefined,
              outputTokens: usage.outputTokens ?? undefined,
            }
          : undefined,
      };
      if (built.citations.length) {
        // The message row must exist before citations reference it.
        await upsertMessage(db, ownerId, conversation.id, {
          id: assistantId,
          role: "assistant",
          parts: [{ type: "text", text: answer }],
          metadata: finalMeta,
          authorPersonaId: persona.id,
        });
        await insertCitations(db, ownerId, assistantId, built.citations);
        for (const c of built.citations) {
          const { chunkId: _chunk, ...data } = c;
          writer.write({ type: "data-citation", id: `cit-${c.n}`, data });
        }
      }
      writer.write({ type: "message-metadata", messageMetadata: finalMeta });
      writer.write({ type: "finish" });
    },
    // 9. Persist the response message (also on abort, as `stopped`).
    onEnd: async ({ responseMessage, isAborted }) => {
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
        authorPersonaId: persona.id,
      }).catch((e) => console.error("[chat] persist failed", e));
    },
  });
  // 10.
  return createUIMessageStreamResponse({ stream });
}

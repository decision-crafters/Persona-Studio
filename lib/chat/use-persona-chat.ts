"use client";
import { useMemo } from "react";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import type { ChatController } from "../types";
import { toViewMessage } from "./to-view";
import {
  pendingApprovalResponses,
  toolCallViewId,
  toolCallsFromMessages,
} from "./tool-view";
import { dataSchemas, metadataSchema, type PersonaUIMessage } from "./types";

/**
 * Real chat (T058): useChat + DefaultChatTransport, sending only the newest message.
 * The server owns history. Exposes the same ChatController the mock chat does.
 */
export function usePersonaChat({
  conversationId,
  personaId,
  initialMessages,
  onActivity,
}: {
  conversationId: string;
  personaId: string;
  initialMessages: PersonaUIMessage[];
  onActivity?: () => void;
}): ChatController {
  const transport = useMemo(
    () =>
      new DefaultChatTransport<PersonaUIMessage>({
        api: "/api/chat",
        // The server owns history: send only the newest message, or the answers to
        // the approval cards in the last reply (chat-stream.md › Approval round-trip).
        prepareSendMessagesRequest: ({ messages }) => {
          const approvals = pendingApprovalResponses(messages.at(-1));
          return {
            body: approvals.length
              ? { conversationId, personaId, approvals }
              : { conversationId, personaId, message: messages.at(-1) },
          };
        },
      }),
    [conversationId, personaId],
  );
  const chat = useChat<PersonaUIMessage>({
    id: conversationId,
    messages: initialMessages,
    transport,
    dataPartSchemas: dataSchemas,
    messageMetadataSchema: metadataSchema,
    // Continue the reply once every approval card in it has been answered.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: () => onActivity?.(),
  });
  const messages = useMemo(
    () =>
      chat.messages.map((m) =>
        toViewMessage(m, new Date().toISOString(), conversationId),
      ),
    [chat.messages, conversationId],
  );
  const streaming = chat.status === "submitted" || chat.status === "streaming";
  const toolCalls = useMemo(
    () =>
      toolCallsFromMessages(chat.messages, {
        conversationId,
        personaId,
        streaming,
      }),
    [chat.messages, conversationId, personaId, streaming],
  );
  const lastFailed = messages.at(-1)?.metadata.status === "failed";
  const error = chat.error
    ? /provider_not_configured/.test(chat.error.message)
      ? "Add a model key (OLLAMA_API_KEY) in your deployment settings to chat."
      : /unauthorized/.test(chat.error.message)
        ? "Your session expired. Sign in again."
        : "The response failed. Try again."
    : lastFailed
      ? "The response failed. Try again."
      : null;
  const { addToolApprovalResponse } = chat;
  return {
    messages,
    toolCalls,
    onDecide: (id, decision) => {
      const call = toolCalls.find(
        (c) => c.id === id || c.id === toolCallViewId(conversationId, id),
      );
      if (!call?.approvalId || call.status !== "pending") return;
      void addToolApprovalResponse({
        id: call.approvalId,
        approved: decision === "approve",
      });
    },
    status: streaming ? "streaming" : error ? "error" : "idle",
    error,
    onSend: (text) => {
      if (streaming || !text.trim()) return;
      chat.clearError();
      void chat.sendMessage({ text: text.trim() });
    },
    onStop: () => void chat.stop(),
    onRetry: () => {
      const lastUser = chat.messages.findLast((m) => m.role === "user");
      if (!lastUser || streaming) return;
      const text = lastUser.parts
        .map((p) => (p.type === "text" ? p.text : ""))
        .join("");
      // Drop the failed turn locally; the server keeps its record and gets a fresh message id.
      chat.setMessages((all) => all.slice(0, all.lastIndexOf(lastUser)));
      chat.clearError();
      void chat.sendMessage({ text });
    },
  };
}

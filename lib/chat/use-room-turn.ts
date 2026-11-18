"use client";
import { useMemo, useRef } from "react";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import { pendingApprovalResponses } from "./tool-view";
import { dataSchemas, metadataSchema, type PersonaUIMessage } from "./types";

/**
 * One speaker's turn in a room round (002 PR3b): the chat transport pointed at
 * `/api/rooms/{roomId}/turn`. The server builds the speaker's view of the room and
 * enforces the turn order; the client only says which slot to run, or answers that slot's
 * own approval cards (the reply then continues automatically, as in direct chat).
 *
 * `useChat` needs a user message to send a request, so starting a turn sends a local
 * placeholder that never reaches the server; only the assistant message is shown.
 */
export type TurnSlotState =
  "waiting" | "running" | "approval" | "finished" | "failed";

const START = "(room turn)";

export function useRoomTurn({
  roomId,
  roundId,
  index,
  personaId,
  turn,
  initial,
  onFinish,
}: {
  roomId: string;
  roundId: string;
  index: number;
  personaId: string;
  turn: "open" | "reply" | "close";
  /** The slot's saved message, when the page reloads mid-round. */
  initial?: PersonaUIMessage;
  onFinish?: () => void;
}) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport<PersonaUIMessage>({
        api: `/api/rooms/${roomId}/turn`,
        prepareSendMessagesRequest: ({ messages }) => {
          const approvals = pendingApprovalResponses(messages.at(-1));
          return {
            body: {
              roundId,
              personaId,
              turn,
              ...(approvals.length ? { approvals } : {}),
            },
          };
        },
      }),
    [roomId, roundId, personaId, turn],
  );
  const chat = useChat<PersonaUIMessage>({
    id: `room-${roundId}-${index}`,
    messages: initial ? [initial] : [],
    transport,
    dataPartSchemas: dataSchemas,
    messageMetadataSchema: metadataSchema,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: () => onFinish?.(),
  });
  // Starts once: an effect may run again before useChat records the first message, and
  // a second request would replace this slot's stream (the server refuses it anyway).
  const startedRef = useRef(chat.messages.length > 0);
  const reply = chat.messages.findLast((m) => m.role === "assistant");
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const pending = !!reply?.parts.some(
    (p) => p.type === "dynamic-tool" && p.state === "approval-requested",
  );
  const state: TurnSlotState = busy
    ? "running"
    : chat.error || reply?.metadata?.status === "failed"
      ? "failed"
      : !reply
        ? "waiting"
        : pending
          ? "approval"
          : "finished";
  return {
    state,
    reply,
    started: chat.messages.length > 0,
    error: chat.error?.message ?? null,
    start: () => {
      if (startedRef.current) return;
      startedRef.current = true;
      void chat.sendMessage({ text: START });
    },
    decide: (approvalId: string, approved: boolean) =>
      void chat.addToolApprovalResponse({ id: approvalId, approved }),
    stop: () => void chat.stop(),
  };
}

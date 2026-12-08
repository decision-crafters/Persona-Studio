"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import { refusal, serverAhead, slotState } from "./room-round-view";
export type { TurnSlotState } from "./room-round-view";
import { pendingApprovalResponses, withGrants } from "./tool-view";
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
const START = "(room turn)";

export function useRoomTurn({
  roomId,
  roundId,
  index,
  personaId,
  turn,
  initial,
  refreshed,
  onFinish,
}: {
  roomId: string;
  roundId: string;
  index: number;
  personaId: string;
  turn: "open" | "reply" | "close";
  /** The slot's saved message, as of the latest page data. */
  initial?: PersonaUIMessage;
  /** New with every page data, so a refused turn is tried again only then. */
  refreshed: unknown;
  onFinish?: () => void;
}) {
  // 027 T027: cards the owner approved for the rest of the room's session.
  // A Set kept for the page's life; adding to it needs no render.
  const [granted] = useState(() => new Set<string>());
  const transport = useMemo(
    () =>
      new DefaultChatTransport<PersonaUIMessage>({
        api: `/api/rooms/${roomId}/turn`,
        prepareSendMessagesRequest: ({ messages }) => {
          const approvals = withGrants(
            pendingApprovalResponses(messages.at(-1)),
            granted,
          );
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
    [roomId, roundId, personaId, turn, granted],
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
  const refused = chat.error ? refusal(chat.error.message) : null;
  const { setMessages, clearError } = chat;
  // #77: the server's reply, when it is further along (a card decided in another tab, or
  // a turn that was marked as not answered); and another try, once the page has new data,
  // at a turn that was refused because another speaker was first.
  const ahead = !busy && serverAhead(reply, initial);
  const seen = useRef(refreshed);
  const again = !busy && refused?.kind === "wait" && !reply;
  useEffect(() => {
    if (ahead && initial) {
      startedRef.current = true;
      setMessages([initial]);
      clearError();
    } else if (again && seen.current !== refreshed) {
      startedRef.current = false;
      setMessages([]);
      clearError();
    }
    if (!busy) seen.current = refreshed;
  }, [ahead, again, busy, initial, refreshed, setMessages, clearError]);
  const state = slotState({ busy, refused, reply });
  return {
    state,
    reply,
    started: chat.messages.length > 0,
    error: refused?.message ?? null,
    start: () => {
      if (startedRef.current) return;
      startedRef.current = true;
      void chat.sendMessage({ text: START });
    },
    /** 027 T027: `grant` approves the card for the rest of the room's session. */
    decide: (approvalId: string, approved: boolean, grant = false) => {
      if (approved && grant) granted.add(approvalId);
      void chat.addToolApprovalResponse({ id: approvalId, approved });
    },
    stop: () => void chat.stop(),
  };
}

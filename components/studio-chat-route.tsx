"use client";
import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "./studio-provider";
import { StudioChat } from "./studio-chat";
import { MissingStudioItem } from "./studio-placeholder";
import { MockChatProvider } from "@/lib/mock-chat";
import type { Message } from "@/lib/types";
import {
  decideToolCall,
  finishToolCall,
  mockToolResult,
  mockToolRunMs,
  type ToolDecision,
} from "@/lib/tool-calls";
export function StudioChatRoute({
  personaId,
  conversationId,
}: {
  personaId: string;
  conversationId: string;
}) {
  const { data, createConversation, updateMessages, updateToolCalls } =
    useStudio();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Timers are not cleared on unmount: the studio store outlives this route,
  // so an approved call still completes if the user navigates away.
  const decide = useCallback(
    (id: string, decision: ToolDecision) => {
      updateToolCalls(personaId, (calls) =>
        decideToolCall(calls, id, decision, new Date().toISOString()),
      );
      if (decision !== "approve") return;
      timers.current.push(
        setTimeout(
          () =>
            updateToolCalls(personaId, (calls) => {
              const call = calls.find((c) => c.id === id);
              return call
                ? finishToolCall(calls, id, {
                    ok: true,
                    result: mockToolResult(call),
                  })
                : calls;
            }),
          mockToolRunMs,
        ),
      );
    },
    [personaId, updateToolCalls],
  );
  const router = useRouter();
  const update = useCallback(
    (id: string, fn: (messages: Message[]) => Message[]) =>
      updateMessages(personaId, id, fn),
    [personaId, updateMessages],
  );
  const entry = data.personas[personaId];
  if (!entry || !entry.conversations.some((c) => c.id === conversationId))
    return <MissingStudioItem />;
  return (
    <MockChatProvider data={entry} updateMessages={update}>
      <StudioChat
        key={conversationId}
        data={entry}
        conversationId={conversationId}
        onDecide={decide}
        onNew={() => {
          const conversation = createConversation(personaId);
          router.push(`/personas/${personaId}/chat/${conversation.id}`);
        }}
      />
    </MockChatProvider>
  );
}

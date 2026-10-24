"use client";
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "./studio-provider";
import { StudioChat } from "./studio-chat";
import { MissingStudioItem } from "./studio-placeholder";
import { MockChatProvider, useMockChat } from "@/lib/mock-chat";
import { usePersonaChat } from "@/lib/chat/use-persona-chat";
import { startConversation } from "@/lib/start-conversation";
import type { PersonaUIMessage } from "@/lib/chat/types";
import type { Message, PersonaData } from "@/lib/types";
import {
  decideToolCall,
  finishToolCall,
  mockToolResult,
  mockToolRunMs,
  type ToolDecision,
} from "@/lib/tool-calls";

type ChatProps = {
  data: PersonaData;
  conversationId: string;
  onNew: () => void;
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
};

function MockChat(props: ChatProps) {
  const chat = useMockChat(props.conversationId);
  return <StudioChat {...props} chat={chat} />;
}

function LiveChat({
  initialMessages,
  ...props
}: ChatProps & { initialMessages: PersonaUIMessage[] }) {
  const router = useRouter();
  const chat = usePersonaChat({
    conversationId: props.conversationId,
    personaId: props.data.persona.id,
    initialMessages,
    onActivity: () => router.refresh(),
  });
  return <StudioChat {...props} chat={chat} />;
}

export function StudioChatRoute({
  personaId,
  conversationId,
  initialMessages,
}: {
  personaId: string;
  conversationId: string;
  initialMessages?: PersonaUIMessage[];
}) {
  const store = useStudio();
  const { data, updateMessages, updateToolCalls } = store;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [error, setError] = useState<string | null>(null);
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
  if (!entry) return <MissingStudioItem />;
  const onNew = () =>
    startConversation(entry, store)
      .then((c) => router.push(`/personas/${personaId}/chat/${c.id}`))
      .catch((e: Error) => setError(e.message));
  if (entry.live) {
    if (!initialMessages) return <MissingStudioItem />;
    return (
      <>
        {error && <p role="alert">{error}</p>}
        <LiveChat
          key={conversationId}
          data={entry}
          conversationId={conversationId}
          initialMessages={initialMessages}
          onDecide={decide}
          onNew={onNew}
        />
      </>
    );
  }
  if (!entry.conversations.some((c) => c.id === conversationId))
    return <MissingStudioItem />;
  return (
    <MockChatProvider data={entry} updateMessages={update}>
      <MockChat
        key={conversationId}
        data={entry}
        conversationId={conversationId}
        onDecide={decide}
        onNew={onNew}
      />
    </MockChatProvider>
  );
}

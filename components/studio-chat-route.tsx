"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "./studio-provider";
import { StudioChat } from "./studio-chat";
import { MissingStudioItem } from "./studio-placeholder";
import { usePersonaChat } from "@/lib/chat/use-persona-chat";
import {
  deleteConversationIn,
  renameConversationIn,
  startConversation,
} from "@/lib/start-conversation";
import type { PersonaUIMessage } from "@/lib/chat/types";
import type { ChatController, PersonaData } from "@/lib/types";
import type { ToolDecision } from "@/lib/tool-calls";

type ChatProps = {
  data: PersonaData;
  conversationId: string;
  onNew: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
};

/**
 * R6 (T114, owner decision 2026-11-08): the synthetic Sample personas
 * (STUDIO_DEMO_DATA=1, never in production) show their stored sample conversation,
 * read-only. The browser-side mock replies and tool timers are gone; chatting needs a
 * real persona.
 */
function SampleChat(props: ChatProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const chat: ChatController = {
    messages: props.data.messages[props.conversationId] ?? [],
    status: notice ? "error" : "idle",
    error: notice,
    onSend: () =>
      setNotice(
        "This is a sample persona, shown only in development. Create your own persona to chat.",
      ),
    onStop: () => {},
    onRetry: () => setNotice(null),
    onDecide: () =>
      setNotice("Sample conversations are read-only; their tools don't run."),
  };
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
  const { data } = store;
  const [error, setError] = useState<string | null>(null);
  // Live chats answer approval cards through usePersonaChat (chat.onDecide).
  const decide = () => {};
  const router = useRouter();
  const entry = data.personas[personaId];
  if (!entry) return <MissingStudioItem />;
  const onNew = () =>
    startConversation(entry, store)
      .then((c) => router.push(`/personas/${personaId}/chat/${c.id}`))
      .catch((e: Error) => setError(e.message));
  const onRename = async (id: string, title: string) => {
    await renameConversationIn(entry, store, id, title);
    if (entry.live) router.refresh();
  };
  // Deleting the open conversation goes back to the persona, which opens the latest one.
  const onDelete = async (id: string) => {
    await deleteConversationIn(entry, store, id);
    if (id === conversationId) router.replace(`/personas/${personaId}`);
    else if (entry.live) router.refresh();
  };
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
          onRename={onRename}
          onDelete={onDelete}
        />
      </>
    );
  }
  if (!entry.conversations.some((c) => c.id === conversationId))
    return <MissingStudioItem />;
  return (
    <SampleChat
      key={conversationId}
      data={entry}
      conversationId={conversationId}
      onDecide={decide}
      onNew={onNew}
      onRename={onRename}
      onDelete={onDelete}
    />
  );
}

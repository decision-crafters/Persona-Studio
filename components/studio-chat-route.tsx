"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "./studio-provider";
import { StudioChat } from "./studio-chat";
import { MissingStudioItem } from "./studio-placeholder";
import { MockChatProvider } from "@/lib/mock-chat";
import type { Message } from "@/lib/types";
export function StudioChatRoute({
  personaId,
  conversationId,
}: {
  personaId: string;
  conversationId: string;
}) {
  const { data, createConversation, updateMessages } = useStudio();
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
        onNew={() => {
          const conversation = createConversation(personaId);
          router.push(`/personas/${personaId}/chat/${conversation.id}`);
        }}
      />
    </MockChatProvider>
  );
}

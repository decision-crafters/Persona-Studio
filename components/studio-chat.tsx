"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMockChat } from "@/lib/mock-chat";
import type { CitationDTO, PersonaData } from "@/lib/types";
import type { ToolDecision } from "@/lib/tool-calls";
import { ChatPage } from "./chat/chat-page";
import { ChatHeader } from "./chat/chat-header";
import { ConversationList } from "./chat/conversation-list";
import { Transcript } from "./chat/transcript";
import { Composer } from "./chat/composer";
import { PersonaContextPanel } from "./persona-context-panel";
export function StudioChat({
  data,
  conversationId,
  onNew,
  onDecide,
}: {
  data: PersonaData;
  conversationId: string;
  onNew: () => void;
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
}) {
  const opener = useRef<HTMLElement | null>(null);
  function closePanel() {
    setPanel(null);
    opener.current?.focus();
    opener.current = null;
  }
  const router = useRouter();
  const chat = useMockChat(conversationId);
  const [panel, setPanel] = useState<"context" | "history" | null>(null);
  const [citation, setCitation] = useState<CitationDTO | null>(null);
  function openContext() {
    setCitation(null);
    setPanel("context");
  }
  return (
    <ChatPage
      persona={data.persona}
      header={
        <ChatHeader
          persona={data.persona}
          historyOpen={panel === "history"}
          contextOpen={panel === "context"}
          onHistory={() => setPanel(panel === "history" ? null : "history")}
          onContext={() => {
            if (panel === "context") setPanel(null);
            else openContext();
          }}
        />
      }
      transcript={
        <Transcript
          data={data}
          chat={chat}
          onContext={openContext}
          onDecide={onDecide}
          onCitation={(next, messageId) => {
            opener.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            const source = data.knowledge.find((s) => s.id === next.sourceId);
            setCitation({
              ...next,
              status: source?.status === "deleted" ? "removed" : next.status,
              conversationId,
              messageId,
              liveChunkAvailable: false,
            });
            setPanel("context");
          }}
        />
      }
      composer={
        <Composer
          name={data.persona.name}
          status={chat.status}
          onSend={chat.onSend}
          onStop={chat.onStop}
        />
      }
      panel={
        panel === "history" ? (
          <ConversationList
            conversations={data.conversations}
            activeId={conversationId}
            onNew={onNew}
            onClose={() => setPanel(null)}
          />
        ) : panel === "context" ? (
          <PersonaContextPanel
            data={data}
            citation={citation}
            toolCalls={data.toolCalls}
            onClose={closePanel}
            onCitation={setCitation}
            onBack={() => setCitation(null)}
            onEdit={() =>
              router.push(`/personas/${data.persona.id}/edit?tab=soul`)
            }
          />
        ) : null
      }
    />
  );
}

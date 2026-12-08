"use client";
import { useRef, useState } from "react";
import { chatModeLabel } from "@/lib/chat/mode-label";
import { useRouter } from "next/navigation";
import type { ChatController, CitationDTO, PersonaData } from "@/lib/types";
import type { ToolDecision } from "@/lib/tool-calls";
import { getCitation } from "@/lib/server/actions/conversations";
import { ChatPage } from "./chat/chat-page";
import { ChatHeader } from "./chat/chat-header";
import { ConversationList } from "./chat/conversation-list";
import { Transcript, anchorInTranscript } from "./chat/transcript";
import { Composer } from "./chat/composer";
import { PersonaContextPanel } from "./persona-context-panel";
import { RunBanner } from "./chat/run-banner";
import { SessionGrants } from "./chat/session-grants";
export function StudioChat({
  data,
  chat,
  conversationId,
  onNew,
  onRename,
  onDelete,
  onDecide,
}: {
  data: PersonaData;
  chat: ChatController;
  conversationId: string;
  onNew: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
}) {
  // Restores focus and the transcript position to the chip that opened the panel.
  const restore = useRef<(() => void) | null>(null);
  function closePanel() {
    setPanel(null);
    restore.current?.();
    restore.current = null;
  }
  const router = useRouter();
  const [panel, setPanel] = useState<"context" | "history" | null>(null);
  const [citation, setCitation] = useState<CitationDTO | null>(null);
  const model = chat.messages.findLast(
    (m) => m.role === "assistant" && m.metadata.model,
  )?.metadata.model;
  // 015 US4 (#193): the model's display name, not its id; the id is in a reply's Details.
  const mode = data.live ? "Live" : "Demo data";
  const modeLabel = chatModeLabel(data.live, model);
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
      banner={
        // 012: a scheduled run's conversation shows which run it is and what it waits
        // for. The banner asks the server (studio data can predate a new run's
        // conversation) and renders nothing for an ordinary chat.
        data.live ? (
          <RunBanner
            conversationId={conversationId}
            refreshKey={`${chat.status}:${chat.messages.length}:${
              (chat.toolCalls ?? []).filter((c) => c.status === "pending")
                .length
            }`}
          />
        ) : null
      }
      grants={
        data.live ? (
          <SessionGrants
            where={{ conversationId }}
            refreshKey={`${chat.status}:${chat.messages.length}:${
              (chat.toolCalls ?? []).filter((c) => c.status === "pending")
                .length
            }`}
          />
        ) : null
      }
      transcript={
        <Transcript
          data={data}
          chat={chat}
          mode={mode}
          onContext={openContext}
          onDecide={onDecide}
          onCitation={(next, messageId) => {
            restore.current =
              document.activeElement instanceof HTMLElement
                ? anchorInTranscript(document.activeElement)
                : null;
            const source = data.knowledge.find((s) => s.id === next.sourceId);
            // Open at once from the snapshot in the message, then recompute status on the server.
            setCitation({
              ...next,
              status:
                !data.live && source?.status === "deleted"
                  ? "removed"
                  : next.status,
              conversationId,
              messageId,
              liveChunkAvailable: false,
            });
            setPanel("context");
            if (data.live)
              getCitation({ citationId: next.citationId })
                .then((result) => {
                  if (result.ok)
                    setCitation((shown) =>
                      shown?.citationId === result.data.citationId
                        ? result.data
                        : shown,
                    );
                })
                .catch(() => {});
          }}
        />
      }
      composer={
        <Composer
          name={data.persona.name}
          status={chat.status}
          onSend={chat.onSend}
          onStop={chat.onStop}
          modeLabel={modeLabel}
          locked={(chat.toolCalls ?? []).some((c) => c.status === "pending")}
        />
      }
      panel={
        panel === "history" ? (
          <ConversationList
            conversations={data.conversations}
            activeId={conversationId}
            onNew={onNew}
            onRename={onRename}
            onDelete={onDelete}
            onClose={() => setPanel(null)}
          />
        ) : panel === "context" ? (
          <PersonaContextPanel
            data={data}
            citation={citation}
            toolCalls={chat.toolCalls ?? data.toolCalls}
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

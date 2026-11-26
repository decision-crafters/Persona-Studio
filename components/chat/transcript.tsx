"use client";
import {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
} from "@/components/ui/message-scroller";
import { Button } from "@/components/ui/button";
import { MessageItem } from "./message-item";
import type {
  ChatController,
  CitationPartData,
  PersonaData,
} from "@/lib/types";
import type { ToolDecision } from "@/lib/tool-calls";

/**
 * Remembers where `element` sits in the transcript viewport and returns a function that
 * puts it back there, so the reading position survives the layout change when a side
 * panel opens and closes (US1 scenario 3).
 */
export function anchorInTranscript(element: HTMLElement) {
  const viewport = element.closest<HTMLElement>(
    '[data-slot="message-scroller-viewport"]',
  );
  if (!viewport) return () => element.focus({ preventScroll: true });
  const offset = () =>
    element.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
  const before = offset();
  return () => {
    element.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (element.isConnected) viewport.scrollTop += offset() - before;
    });
  };
}

export function Transcript({
  data,
  chat,
  onCitation,
  onContext,
  onDecide,
  mode,
}: {
  data: PersonaData;
  chat: ChatController;
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
  onCitation: (citation: CitationPartData, messageId: string) => void;
  onContext: () => void;
  /** Live or demo data; the model's name is shown once, in the composer footer. */
  mode: string;
}) {
  const titles = data.knowledge
    .filter((s) => s.status === "ready")
    .map((s) => s.title);
  const questions = titles.length
    ? [
        `What are the key ideas in “${titles[0]}”?`,
        `What assumptions should we question in “${titles[1] ?? titles[0]}”?`,
        `What next step would you suggest from “${titles[2] ?? titles[0]}”?`,
      ]
    : [
        "What perspective can you bring?",
        "What knowledge should I share with you?",
        "Help me frame a thoughtful question.",
      ];
  return (
    <MessageScrollerProvider>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent className="transcript">
            <div className="chat-date">
              A NEW PERSPECTIVE · {mode.toUpperCase()}
            </div>
            {!chat.messages.length ? (
              <section className="empty-state">
                <h2>Start a conversation with {data.persona.name}</h2>
                <p>
                  {titles.length
                    ? "A few starting points from this persona’s knowledge."
                    : "No knowledge sources yet. Start with a question, or add sources in the editor."}
                </p>
                <div className="flex flex-col gap-3">
                  {questions.map((question) => (
                    <Button
                      key={question}
                      variant="outline"
                      className="h-auto whitespace-normal py-3"
                      onClick={() => chat.onSend(question)}
                    >
                      {question}
                    </Button>
                  ))}
                </div>
              </section>
            ) : (
              chat.messages.map((message) => (
                <MessageItem
                  key={message.id}
                  message={message}
                  persona={data.persona}
                  toolCalls={chat.toolCalls ?? data.toolCalls}
                  onDecide={chat.onDecide ?? onDecide}
                  streaming={
                    chat.status === "streaming" &&
                    message.id === chat.messages.at(-1)?.id
                  }
                  onCitation={onCitation}
                  onContext={onContext}
                  canSaveToArtifacts
                />
              ))
            )}
            {chat.error && (
              <div className="approval-card" role="alert">
                <p>{chat.error}</p>
                <Button variant="outline" onClick={chat.onRetry}>
                  Retry
                </Button>
              </div>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
      </MessageScroller>
    </MessageScrollerProvider>
  );
}

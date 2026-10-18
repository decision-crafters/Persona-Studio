"use client";
import {
  Message as MessageRoot,
  MessageContent,
} from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Portrait } from "@/lib/personas";
import type { CitationPartData, Message, Persona, ToolCall } from "@/lib/types";
import type { ToolDecision } from "@/lib/tool-calls";
import { ToolCallCard } from "./tool-call-card";
export function MessageItem({
  message,
  persona,
  streaming,
  toolCalls,
  onDecide,
  onCitation,
  onContext,
}: {
  message: Message;
  persona: Persona;
  toolCalls: ToolCall[];
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
  streaming: boolean;
  onCitation: (citation: CitationPartData, messageId: string) => void;
  onContext: () => void;
}) {
  const human = message.role === "user";
  const { createdAt, status, grounded } = message.metadata;
  return (
    <MessageRoot className={human ? "human-message" : "persona-message"}>
      <span className="chat-avatar">
        {human ? (
          <span className="profile-avatar">You</span>
        ) : (
          <button
            aria-label={`View ${persona.name} context`}
            onClick={onContext}
          >
            <Portrait persona={persona} size={34} />
          </button>
        )}
      </span>
      <MessageContent>
        <div className="message-name">
          {human ? "You" : persona.name}
          <span>
            {human ? "You" : persona.identity} ·{" "}
            <time dateTime={createdAt}>
              {new Date(createdAt).toISOString().slice(11, 16)} UTC
            </time>
          </span>
        </div>
        <Bubble variant="ghost">
          <BubbleContent>
            <div className="whitespace-pre-wrap">
              {message.parts.map((part, i) => {
                if (part.type === "text")
                  return <span key={i}>{part.text}</span>;
                if (part.type === "tool-call") return null;
                return (
                  <span className="citation" key={i}>
                    <button
                      type="button"
                      className="citation-chip"
                      aria-label={`Citation ${part.data.n}: ${part.data.sourceTitle}, ${part.data.location}${part.data.status === "changed" ? " (source updated)" : ""}`}
                      onClick={() => onCitation(part.data, message.id)}
                    >
                      [{part.data.n}]
                    </button>
                  </span>
                );
              })}
              {streaming && (
                <span role="status" aria-label="Generating response">
                  <span className="stream-cursor" />
                  Thinking…
                </span>
              )}
              {status === "stopped" && (
                <span role="status">Response stopped.</span>
              )}
              {status === "failed" && <span>Response failed.</span>}
            </div>
          </BubbleContent>
        </Bubble>
        {message.parts.map((part) => {
          if (part.type !== "tool-call") return null;
          const call = toolCalls.find((c) => c.id === part.toolCallId);
          return call ? (
            <ToolCallCard
              key={part.toolCallId}
              call={call}
              persona={persona}
              onDecide={onDecide}
            />
          ) : (
            <p key={part.toolCallId} className="tool-call">
              Tool call unavailable.
            </p>
          );
        })}
        {!human && !streaming && status === "complete" && (
          <small className="text-muted-foreground">
            {grounded
              ? "Grounded in demo knowledge"
              : "Not grounded · No ready sources"}
          </small>
        )}
      </MessageContent>
    </MessageRoot>
  );
}

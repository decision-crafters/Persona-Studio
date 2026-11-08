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
import { MemoryProposalCard } from "./memory-proposal-card";
import { splitMarkers } from "@/lib/chat/to-view";
import { formatUsage } from "@/lib/chat/usage";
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
  const { createdAt, status, grounded, usage } = message.metadata;
  const usageText = formatUsage(usage);
  const citations = message.parts.flatMap((p) =>
    p.type === "data-citation" ? [p.data] : [],
  );
  const byLabel = new Map(citations.map((c) => [c.n, c]));
  const known = new Set(byLabel.keys());
  const text = message.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("");
  const placed = new Set(
    splitMarkers(text, known).flatMap((s) =>
      s.kind === "marker" ? [s.label] : [],
    ),
  );
  // Citations not referenced inline (demo data) render after the text.
  const unplaced = citations.filter((c) => !placed.has(c.n));
  const retrieval = message.parts.find(
    (p) => p.type === "data-retrieval",
  )?.data;
  const sources = message.parts.flatMap((p) =>
    p.type === "source-document" ? [p] : [],
  );
  const chip = (c: CitationPartData, key: string) => (
    <span className="citation" key={key}>
      <button
        type="button"
        className="citation-chip"
        aria-label={`Citation ${c.n}: ${c.sourceTitle}, ${c.location}${c.status === "changed" ? " (source updated)" : ""}`}
        onClick={() => onCitation(c, message.id)}
      >
        [{c.n}]
      </button>
    </span>
  );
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
        {message.parts.map((part) =>
          part.type === "data-tool-source-error" ? (
            <p
              key={`src-err-${part.data.sourceName}`}
              role="alert"
              className="text-sm text-destructive"
            >
              {part.data.signIn ? (
                <>
                  {part.data.sourceName} needs you to sign in again. Open the
                  Tools tab and choose &ldquo;Sign in again&rdquo;.
                </>
              ) : (
                <>
                  {part.data.sourceName} is unavailable ({part.data.message}).
                </>
              )}{" "}
              This reply uses {persona.name}&rsquo;s knowledge only.
            </p>
          ) : null,
        )}
        {!human && retrieval && (
          <details className="text-muted-foreground text-sm">
            <summary>
              Searched {retrieval.sources}{" "}
              {retrieval.sources === 1 ? "source" : "sources"}
              {retrieval.mode === "lexical" ? " · keyword search" : ""}
            </summary>
            <ul>
              {sources.map((s) => (
                <li key={s.sourceId}>{s.title}</li>
              ))}
            </ul>
          </details>
        )}
        <Bubble variant="ghost">
          <BubbleContent>
            <div className="whitespace-pre-wrap">
              {message.parts.map((part, i) => {
                if (part.type !== "text") return null;
                return splitMarkers(part.text, known).map((seg, j) =>
                  seg.kind === "text" ? (
                    <span key={`${i}-${j}`}>{seg.text}</span>
                  ) : (
                    chip(byLabel.get(seg.label)!, `${i}-${j}`)
                  ),
                );
              })}
              {unplaced.map((c) => chip(c, c.citationId))}
              {streaming && (
                <span role="status" aria-label="Generating response">
                  <span className="stream-cursor" />
                  Thinking…
                </span>
              )}
              {status === "stopped" && (
                <span role="status"> Response stopped.</span>
              )}
              {status === "failed" && <span> Response failed.</span>}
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
        {message.parts.map((part) =>
          part.type === "data-memory-proposal" ? (
            <MemoryProposalCard
              key={part.data.memoryId}
              proposal={part.data}
              persona={persona}
            />
          ) : null,
        )}
        {!human && !streaming && status === "complete" && (
          <small className="text-muted-foreground">
            {grounded
              ? `Grounded in ${new Set(citations.map((c) => c.sourceId ?? c.sourceTitle)).size === 1 ? "1 source" : `${new Set(citations.map((c) => c.sourceId ?? c.sourceTitle)).size} sources`}`
              : "Not grounded in this persona’s knowledge"}
          </small>
        )}
        {!human && !streaming && usageText && (
          <small
            className="text-muted-foreground tabular-nums"
            data-testid="message-usage"
            title="Tokens the model reported for this reply"
          >
            {usageText}
          </small>
        )}
      </MessageContent>
    </MessageRoot>
  );
}

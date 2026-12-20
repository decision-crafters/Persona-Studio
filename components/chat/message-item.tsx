"use client";
import { showsUncoveredNotice } from "@/lib/chat/grounding";
import {
  Message as MessageRoot,
  MessageContent,
} from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Portrait } from "@/lib/personas";
import type {
  CitationPartData,
  Message,
  MessagePart,
  Persona,
  ToolCall,
} from "@/lib/types";
import type { ToolDecision } from "@/lib/tool-calls";
import { ToolCallCard } from "./tool-call-card";
import { MemoryProposalCard } from "./memory-proposal-card";
import { ScheduleProposalCard } from "./schedule-proposal-card";
import { DriveProposalCard } from "@/components/drive/drive-proposal-card";
import { ArtifactProposalCard } from "@/components/artifacts/artifact-proposal-card";
import { splitMarkers, uniqueCitations } from "@/lib/chat/to-view";
import { ReplyMarkdown } from "./reply-markdown";
import { formatUsage } from "@/lib/chat/usage";
import { LocalTime } from "@/components/local-time";
import { useState, type ReactNode } from "react";
import { useOptionalStudio } from "@/components/studio-provider";
import Link from "next/link";
import { Files, HardDrive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SaveToDriveDialog } from "@/components/drive/save-to-drive-dialog";
import { saveReplyAsArtifactAction } from "@/lib/server/actions/artifacts";
import { plural } from "@/lib/plural";
import { stopText } from "@/lib/chat/stop-reason";
export function MessageItem({
  message,
  persona,
  streaming,
  toolCalls,
  onDecide,
  onCitation,
  onContext,
  canSaveToArtifacts = false,
  groundingInDetails = false,
  note,
}: {
  message: Message;
  persona: Persona;
  toolCalls: ToolCall[];
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
  streaming: boolean;
  onCitation: (citation: CitationPartData, messageId: string) => void;
  onContext: () => void;
  /** Persona chat, and room replies (#19 c). */
  canSaveToArtifacts?: boolean;
  /** Rooms: keep the grounding line inside Details so it does not repeat (#11). */
  groundingInDetails?: boolean;
  /** 021: which reply this one takes up (rooms), under its name. */
  note?: ReactNode;
}) {
  const human = message.role === "user";
  const initials = useOptionalStudio()?.data.viewer.initials ?? "";
  const [savingToDrive, setSavingToDrive] = useState(false);
  const [artifactId, setArtifactId] = useState<string | null>(null);
  const [savingArtifact, setSavingArtifact] = useState(false);
  const [artifactError, setArtifactError] = useState("");

  async function saveReply() {
    setSavingArtifact(true);
    setArtifactError("");
    const result = await saveReplyAsArtifactAction({
      personaId: persona.id,
      messageId: message.id,
    });
    setSavingArtifact(false);
    if (!result.ok) {
      setArtifactError(result.error.message);
      return;
    }
    setArtifactId(result.data.artifactId);
  }
  const { createdAt, status, grounded, usage, model } = message.metadata;
  const usageText = formatUsage(usage);
  // Once each: a resumed or replayed turn must not show one source as two chips.
  const citations = uniqueCitations(message.parts);
  const sourceCount = new Set(citations.map((c) => c.sourceId ?? c.sourceTitle))
    .size;
  const groundingText = grounded
    ? `Grounded in ${sourceCount === 1 ? "1 source" : `${sourceCount} sources`}`
    : message.parts.some(
          (p) =>
            p.type === "data-memory-proposal" ||
            p.type === "data-schedule-proposal" ||
            p.type === "data-drive-document-proposal" ||
            p.type === "data-artifact-proposal",
        )
      ? "From your conversation, not from this persona’s knowledge"
      : "Not grounded in this persona’s knowledge";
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
          // 015 US5 (#194, R11): "You" is shown once, in the header below.
          <span className="profile-avatar" aria-hidden="true">
            {initials}
          </span>
        ) : (
          // R19: say what opens; the portrait alone doesn't.
          <button
            aria-label={`Open ${persona.name}'s context: soul, sources and memory`}
            title={`${persona.name}'s context`}
            onClick={onContext}
          >
            <Portrait persona={persona} size={34} decorative />
          </button>
        )}
      </span>
      <MessageContent>
        <div className="message-name">
          {human ? "You" : persona.name}
          <span>
            {human ? null : <>{persona.identity} · </>}
            <LocalTime iso={createdAt} />
          </span>
        </div>
        {note}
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
              Searched {plural(retrieval.sources, "source")}
              {retrieval.mode === "lexical" ? " · keyword search" : ""}
            </summary>
            <ul>
              {sources.map((s) => (
                <li key={s.sourceId}>{s.title}</li>
              ))}
            </ul>
          </details>
        )}
        {/*
          R6 (R3 carry-over): parts render in the order they happened, so text written
          before a tool call sits above its card and the answer after it sits below. A
          bubble appears only when it has text or a status to show (no empty bubble
          while a card waits).
        */}
        {(() => {
          type Block =
            | {
                kind: "text";
                key: string;
                parts: { i: number; text: string }[];
              }
            | { kind: "tool"; key: string; toolCallId: string }
            | {
                kind: "memory";
                key: string;
                part: Extract<MessagePart, { type: "data-memory-proposal" }>;
              }
            | {
                kind: "schedule";
                key: string;
                part: Extract<MessagePart, { type: "data-schedule-proposal" }>;
              }
            | {
                kind: "drive";
                key: string;
                part: Extract<
                  MessagePart,
                  { type: "data-drive-document-proposal" }
                >;
              }
            | {
                kind: "artifact";
                key: string;
                part: Extract<MessagePart, { type: "data-artifact-proposal" }>;
              };
          const blocks: Block[] = [];
          message.parts.forEach((part, i) => {
            if (part.type === "text") {
              if (!part.text) return;
              const last = blocks.at(-1);
              if (last?.kind === "text")
                last.parts.push({ i, text: part.text });
              else
                blocks.push({
                  kind: "text",
                  key: `text-${i}`,
                  parts: [{ i, text: part.text }],
                });
            } else if (part.type === "tool-call")
              blocks.push({
                kind: "tool",
                key: part.toolCallId,
                toolCallId: part.toolCallId,
              });
            else if (part.type === "data-memory-proposal")
              blocks.push({ kind: "memory", key: part.data.memoryId, part });
            else if (part.type === "data-schedule-proposal")
              blocks.push({
                kind: "schedule",
                key: part.data.proposalId,
                part,
              });
            else if (part.type === "data-drive-document-proposal")
              blocks.push({ kind: "drive", key: part.data.creationId, part });
            else if (part.type === "data-artifact-proposal")
              blocks.push({
                kind: "artifact",
                key: part.data.proposalId,
                part,
              });
          });
          const statusNode =
            streaming || status === "stopped" || status === "failed" ? (
              <>
                {streaming && (
                  <span role="status" aria-label="Generating response">
                    <span className="stream-cursor" />
                    Thinking…
                  </span>
                )}
                {status === "stopped" && (
                  <span role="status">
                    {" "}
                    {stopText(
                      message.metadata.stopReason,
                      message.parts.some(
                        (p) => p.type === "text" && !!p.text.trim(),
                      ),
                    )}
                  </span>
                )}
                {status === "failed" && <span> Response failed.</span>}
              </>
            ) : null;
          const lastText = blocks.findLastIndex((b) => b.kind === "text");
          const extras = unplaced.length > 0 || statusNode;
          const bubble = (
            key: string,
            parts: { i: number; text: string }[],
            withExtras: boolean,
          ) => (
            <Bubble variant="ghost" key={key}>
              <BubbleContent>
                {human ? (
                  <div className="whitespace-pre-wrap">
                    {parts.map(({ i, text }) => (
                      <span key={i}>{text}</span>
                    ))}
                  </div>
                ) : (
                  parts.length > 0 && (
                    // R12: a reply renders as sanitized Markdown (threat-model I6–I8).
                    <ReplyMarkdown
                      text={parts.map((p) => p.text).join("")}
                      known={known}
                      renderChip={(label) => {
                        const c = byLabel.get(label);
                        return c ? chip(c, `chip-${label}`) : `[${label}]`;
                      }}
                    />
                  )
                )}
                {(withExtras && unplaced.length > 0) ||
                (withExtras && statusNode) ? (
                  <div>
                    {withExtras && unplaced.map((c) => chip(c, c.citationId))}
                    {withExtras && statusNode}
                  </div>
                ) : null}
              </BubbleContent>
            </Bubble>
          );
          // Streaming with no text after the last card: the status goes in its own bubble.
          const statusAtEnd =
            extras &&
            (lastText === -1 || (streaming && lastText < blocks.length - 1));
          return (
            <>
              {!human &&
                !streaming &&
                showsUncoveredNotice(
                  message.metadata,
                  // Apart, so a statement before a tool call can't run into a question.
                  message.parts
                    .flatMap((p) => (p.type === "text" ? [p.text] : []))
                    .join("\n"),
                ) && (
                  <p className="source-banner" role="note">
                    This persona&rsquo;s knowledge doesn&rsquo;t cover this. The
                    reply below isn&rsquo;t from its sources.
                  </p>
                )}
              {blocks.map((b, idx) => {
                if (b.kind === "text")
                  return bubble(
                    b.key,
                    b.parts,
                    !!extras && !statusAtEnd && idx === lastText,
                  );
                if (b.kind === "tool") {
                  const call = toolCalls.find((c) => c.id === b.toolCallId);
                  return call ? (
                    <ToolCallCard
                      key={b.key}
                      call={call}
                      persona={persona}
                      onDecide={onDecide}
                    />
                  ) : (
                    <p key={b.key} className="tool-call">
                      Tool call unavailable.
                    </p>
                  );
                }
                if (b.kind === "drive")
                  return (
                    <DriveProposalCard
                      key={b.key}
                      proposal={b.part.data}
                      persona={persona}
                    />
                  );
                if (b.kind === "artifact")
                  return (
                    <ArtifactProposalCard
                      key={b.key}
                      proposal={b.part.data}
                      persona={persona}
                    />
                  );
                if (b.kind === "schedule")
                  return (
                    <ScheduleProposalCard
                      key={b.key}
                      proposal={b.part.data}
                      persona={persona}
                    />
                  );
                return (
                  <MemoryProposalCard
                    key={b.key}
                    proposal={b.part.data}
                    persona={persona}
                  />
                );
              })}
              {statusAtEnd && bubble("status", [], true)}
            </>
          );
        })()}
        {!human &&
          !streaming &&
          status === "complete" &&
          !groundingInDetails && (
            <small className="text-muted-foreground">{groundingText}</small>
          )}
        {/* 015 US4 (#193): the model id and token counts are details, not reply text. */}
        {!human &&
          !streaming &&
          (model ||
            usageText ||
            (groundingInDetails && status === "complete")) && (
            <details className="reply-details">
              <summary>Details</summary>
              <dl>
                {groundingInDetails && status === "complete" && (
                  <>
                    <dt>Grounding</dt>
                    <dd>{groundingText}</dd>
                  </>
                )}
                {model && (
                  <>
                    <dt>Model</dt>
                    <dd>{model}</dd>
                  </>
                )}
                {usageText && (
                  <>
                    <dt>Tokens</dt>
                    <dd className="tabular-nums" data-testid="message-usage">
                      {usageText}
                    </dd>
                  </>
                )}
              </dl>
            </details>
          )}
        {!human && !streaming && status === "complete" && (
          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSavingToDrive(true)}
            >
              <HardDrive size={14} aria-hidden />
              Save to Drive
            </Button>
            {canSaveToArtifacts &&
              (artifactId ? (
                <Link
                  href={`/artifacts/${artifactId}`}
                  className="inline-flex h-8 items-center gap-1 rounded-md px-3 text-sm font-medium hover:bg-muted"
                >
                  <Files size={14} aria-hidden />
                  Open in Artifacts
                </Link>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={savingArtifact}
                  onClick={() => void saveReply()}
                >
                  <Files size={14} aria-hidden />
                  {savingArtifact ? "Saving…" : "Save to Artifacts"}
                </Button>
              ))}
            {artifactError ? <p role="alert">{artifactError}</p> : null}
            {savingToDrive && (
              <SaveToDriveDialog
                personaId={persona.id}
                origin={{ kind: "reply", messageId: message.id }}
                onOpenChange={(open) => !open && setSavingToDrive(false)}
              />
            )}
          </div>
        )}
      </MessageContent>
    </MessageRoot>
  );
}

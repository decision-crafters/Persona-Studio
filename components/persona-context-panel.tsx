"use client";
import { useEffect } from "react";
import Link from "next/link";
import {
  ExternalLink,
  FileText,
  Lock,
  TriangleAlert,
  Wrench,
  X,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import type { CitationDTO, PersonaData, ToolCall } from "@/lib/types";
import { WholeDocument } from "./whole-document";
import { useMemories } from "./memory-panel";
export function PersonaContextPanel({
  data,
  citation,
  toolCalls = [],
  shared = false,
  onClose,
  onCitation,
  onBack,
  onEdit,
}: {
  data: PersonaData;
  citation: CitationDTO | null;
  toolCalls?: ToolCall[];
  shared?: boolean;
  onClose: () => void;
  onCitation: (citation: CitationDTO) => void;
  onBack: () => void;
  onEdit: () => void;
}) {
  const { persona, knowledge, toolSources } = data;
  // T097: saved personas show accepted memories from the server; demo data is local.
  const live = useMemories(persona.id, !!data.live && !shared);
  const accepted = data.live
    ? (live.memory?.accepted ?? [])
    : data.memories.filter((m) => m.status === "accepted");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const toolCall = citation?.toolCallId
    ? toolCalls.find((t) => t.id === citation.toolCallId)
    : undefined;
  let snapshot: unknown = citation?.passage;
  if (citation?.kind === "tool_result") {
    try {
      snapshot = JSON.parse(citation.passage);
    } catch {
      snapshot = citation.passage;
    }
  }
  return (
    <aside
      className="context-panel persona-context"
      style={personaStyle(persona)}
      role="complementary"
      aria-label={citation ? "Source passage" : "Persona context"}
    >
      <header>
        <h2>
          {citation
            ? "Source passage"
            : shared
              ? "Room memory"
              : `${persona.name} · Context`}
        </h2>
        <button aria-label="Close context" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      {citation ? (
        <article
          className="context-body source-document"
          key={citation.citationId}
        >
          <Button variant="ghost" size="sm" onClick={onBack}>
            Back to persona context
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{citation.sourceKind}</Badge>
            <Badge variant="outline">[{citation.n}]</Badge>
          </div>
          <h3>{citation.sourceTitle}</h3>
          <small>{citation.location}</small>
          {citation.sourceLink && (
            <a
              className="inline-flex items-center gap-1 underline"
              href={citation.sourceLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} aria-hidden />
              Open in Google Drive
            </a>
          )}
          {citation.status === "changed" && (
            <div className="source-banner" role="status">
              <TriangleAlert size={14} aria-hidden />
              <span>
                Source updated since this answer.{" "}
                <Link
                  href={`/personas/${persona.id}/edit?tab=knowledge`}
                  className="underline"
                >
                  View current
                </Link>
              </span>
            </div>
          )}
          {citation.status === "removed" && (
            <div className="source-banner" role="status">
              <TriangleAlert size={14} aria-hidden />
              <span>
                This source was removed. Showing the passage captured at that
                time.
              </span>
            </div>
          )}
          {citation.kind === "tool_result" ? (
            <>
              <p className="flex items-center gap-2">
                <Wrench size={14} aria-hidden />
                <b>
                  {toolCall
                    ? `${toolCall.sourceName} · ${toolCall.toolName}`
                    : citation.sourceTitle}
                </b>
              </p>
              <p>What the tool returned at the time. It isn&rsquo;t updated.</p>
              <h4>RESULT SNAPSHOT</h4>
              <pre
                tabIndex={0}
                ref={(element) => element?.focus({ preventScroll: true })}
                className="source-snapshot"
              >
                {typeof snapshot === "string"
                  ? snapshot
                  : JSON.stringify(snapshot, null, 2)}
              </pre>
            </>
          ) : (
            <>
              {citation.contextBefore && (
                <p className="source-context">{citation.contextBefore}</p>
              )}
              <p>
                <mark
                  tabIndex={0}
                  ref={(element) => element?.focus({ preventScroll: true })}
                >
                  {citation.passage}
                </mark>
              </p>
              {citation.contextAfter && (
                <p className="source-context">{citation.contextAfter}</p>
              )}
              <WholeDocument citation={citation} />
            </>
          )}
          <small className="source-context">
            Captured snapshot. Press Escape to close.
          </small>
        </article>
      ) : shared ? (
        <div className="context-body">
          <h3>Room memory is not available yet.</h3>
          <p>All persona memories are private and are never included here.</p>
        </div>
      ) : (
        <Tabs defaultValue="soul" key={persona.id}>
          <TabsList variant="line">
            <TabsTrigger value="soul">Soul</TabsTrigger>
            <TabsTrigger value="knowledge">Knowledge</TabsTrigger>
            <TabsTrigger value="memory">Memory</TabsTrigger>
            <TabsTrigger value="tools">Tools</TabsTrigger>
          </TabsList>
          <TabsContent value="soul" className="context-body">
            <Portrait persona={persona} size={64} />
            <h3 className="persona-name">{persona.name}</h3>
            <p>{persona.backstory}</p>
            <h4>GUIDING VALUES</h4>
            <div className="flex flex-wrap gap-2">
              {persona.values.map((value, i) => (
                <Badge variant="secondary" key={`${value}-${i}`}>
                  {value}
                </Badge>
              ))}
            </div>
            <h4>VOICE</h4>
            <p>{persona.voiceGuide || "No voice guide yet."}</p>
            <h4>BOUNDARIES</h4>
            {persona.boundaries.map((b, i) => (
              <p key={i}>{b}</p>
            ))}
            <Button variant="outline" onClick={onEdit}>
              Edit persona
            </Button>
          </TabsContent>
          <TabsContent value="knowledge" className="context-body">
            {knowledge
              .filter((s) => s.status !== "deleted")
              .map((s) => {
                const snapshot = data.citations.find(
                  (c) => c.sourceId === s.id,
                );
                return (
                  <button
                    className="source-row"
                    key={s.id}
                    disabled={!snapshot}
                    onClick={() => {
                      if (snapshot) onCitation(snapshot);
                    }}
                  >
                    <FileText size={18} />
                    <span>
                      <b>{s.title}</b>
                      <small>
                        {s.kind} · {s.status} · v{s.version}
                        {snapshot ? " · Read passage" : ""}
                      </small>
                    </span>
                  </button>
                );
              })}
            {!knowledge.some((s) => s.status !== "deleted") && (
              <p>No knowledge sources yet.</p>
            )}
          </TabsContent>
          <TabsContent value="memory" className="context-body">
            <h4>
              <Lock size={13} />
              PRIVATE MEMORY
            </h4>
            {accepted.length ? (
              <ul className="memory-list" aria-label="Private memories">
                {accepted.map((m) => (
                  <li key={m.id}>{m.text}</li>
                ))}
              </ul>
            ) : (
              <p>
                {data.live && !live.memory && !live.error
                  ? "Loading…"
                  : "No private memories yet."}
              </p>
            )}
            {/* R6 (R4 live check): proposals still waiting for a decision. */}
            {data.live && !!live.memory?.proposed.length && (
              <>
                <h4>WAITING FOR YOU</h4>
                <ul className="memory-list" aria-label="Pending proposals">
                  {live.memory.proposed.map((m) => (
                    <li key={m.id}>
                      {m.text}
                      <small> · decide on its card in the chat</small>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <small>Only you and {persona.name}. Not shared in rooms.</small>
          </TabsContent>
          <TabsContent value="tools" className="context-body">
            {toolSources.flatMap((s) =>
              s.tools.map((t) => (
                <div className="tool-setting" key={t.id}>
                  <span>
                    {s.name} · {t.name}
                    <small>
                      {t.permission === "approval"
                        ? "Needs approval"
                        : t.permission === "auto"
                          ? "Read-only auto"
                          : "Disabled"}
                    </small>
                  </span>
                  <Badge variant="outline">
                    {t.permission === "off" ? "Off" : "On"}
                  </Badge>
                </div>
              )),
            )}
            {!toolSources.length && <p>No tools connected.</p>}
            <Button variant="outline" onClick={onEdit}>
              Edit permissions
            </Button>
          </TabsContent>
        </Tabs>
      )}
    </aside>
  );
}

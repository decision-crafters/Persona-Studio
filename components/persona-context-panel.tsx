"use client";
import { FileText, Lock, X } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import type { CitationDTO, PersonaData } from "@/lib/types";
export function PersonaContextPanel({
  data,
  citation,
  shared = false,
  onClose,
  onCitation,
  onBack,
  onEdit,
}: {
  data: PersonaData;
  citation: CitationDTO | null;
  shared?: boolean;
  onClose: () => void;
  onCitation: (citation: CitationDTO) => void;
  onBack: () => void;
  onEdit: () => void;
}) {
  const { persona, knowledge, memories, toolSources } = data;
  return (
    <aside
      className="context-panel persona-context"
      style={personaStyle(persona)}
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
          <Badge variant="secondary">
            Demo snapshot · {citation.sourceKind}
          </Badge>
          <h3>{citation.sourceTitle}</h3>
          <small>
            {citation.location} · {citation.status}
          </small>
          {citation.status !== "current" && (
            <p role="status">
              {citation.status === "changed"
                ? "The source has changed since this passage was captured."
                : "The source was removed. This captured passage is still available."}
            </p>
          )}
          {citation.contextBefore && <p>{citation.contextBefore}</p>}
          <p>
            <mark
              tabIndex={0}
              ref={(element) => element?.focus({ preventScroll: true })}
            >
              {citation.passage}
            </mark>
          </p>
          {citation.contextAfter && <p>{citation.contextAfter}</p>}
          {citation.toolCallId && (
            <small>Tool call: {citation.toolCallId}</small>
          )}
          <small>
            Captured demo passage. Full source documents are not available in
            this preview.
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
            <p>
              {memories
                .filter((m) => m.status === "accepted")
                .map((m) => m.text)
                .join("\n") || "No private memories yet."}
            </p>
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

"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  FileText,
  Plus,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import {
  PERMISSION_ASKS_FIRST,
  PERMISSION_OFF,
  PERMISSION_RUNS_WITHOUT_CARD,
} from "@/lib/tool-permission-words";
import { KnowledgePanel } from "./knowledge-panel";
import { ToolsPanel } from "./tools-panel";
import { MemoryPanel } from "./memory-panel";
import { SchedulesPanel } from "./schedules-panel";
import type {
  EditorTab,
  KnowledgeSource,
  Persona,
  PersonaData,
  Tool,
} from "@/lib/types";
import {
  DangerZone,
  ExportPersona,
  ImportPersona,
  VersionsList,
} from "./persona-portability";
import { ModelPicker } from "./model-picker";
export const editorTabs: EditorTab[] = [
  "soul",
  "knowledge",
  "memory",
  "tools",
  "schedules",
  "boundaries",
  "versions",
];
/** 001 T109: what a tone value means, for screen readers ("80 of 100, warm"). */
export function toneText(key: "warmth" | "directness", value: number): string {
  const [low, mid, high] =
    key === "warmth"
      ? ["reserved", "balanced", "warm"]
      : ["exploratory", "balanced", "direct"];
  const word = value < 34 ? low : value < 67 ? mid : high;
  return `${value} of 100, ${word}`;
}

export function PersonaEditor({
  data,
  tab,
  createMode,
  onTab,
  onSave,
  onCancel,
  uploadMode = "local",
}: {
  data: PersonaData;
  tab: EditorTab;
  createMode: boolean;
  onTab: (tab: EditorTab) => void;
  onSave: (data: PersonaData) => void;
  onCancel: () => void;
  uploadMode?: "blob" | "local";
}) {
  const [draft, setDraft] = useState(data);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [showUrl, setShowUrl] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const persona = draft.persona;
  function change(update: Partial<Persona>) {
    setDraft((prev) => ({ ...prev, persona: { ...prev.persona, ...update } }));
  }
  function addFiles(files: File[]) {
    const valid = files.filter((f) => /\.(pdf|txt|md|markdown)$/i.test(f.name));
    if (valid.length !== files.length)
      setError("Choose PDF, text, or Markdown files.");
    const knowledge: KnowledgeSource[] = valid.map((f) => ({
      id: crypto.randomUUID(),
      personaId: persona.id,
      title: f.name,
      kind: /\.pdf$/i.test(f.name)
        ? "pdf"
        : /\.(md|markdown)$/i.test(f.name)
          ? "markdown"
          : "text",
      status: "queued",
      passageCount: 0,
      createdAt: new Date().toISOString(),
      version: 1,
    }));
    setDraft((prev) => ({
      ...prev,
      knowledge: [...prev.knowledge, ...knowledge],
    }));
  }
  function editMemory(visibility: "private", text: string) {
    setDraft((prev) => ({
      ...prev,
      memories: [
        ...prev.memories.filter((m) => m.visibility !== visibility),
        ...(text.trim()
          ? [
              {
                id:
                  prev.memories.find((m) => m.visibility === visibility)?.id ??
                  crypto.randomUUID(),
                personaId: persona.id,
                text,
                status: "accepted" as const,
                visibility,
                createdAt:
                  prev.memories.find((m) => m.visibility === visibility)
                    ?.createdAt ?? new Date().toISOString(),
              },
            ]
          : []),
      ],
    }));
  }
  function permission(sourceId: string, toolId: string, value: string) {
    if (value !== "auto" && value !== "approval" && value !== "off") return;
    const next: Tool["permission"] = value;
    setDraft((prev) => ({
      ...prev,
      toolSources: prev.toolSources.map((s) =>
        s.id === sourceId
          ? {
              ...s,
              tools: s.tools.map((t) =>
                t.id === toolId
                  ? {
                      ...t,
                      permission:
                        t.kind !== "read" && next === "auto"
                          ? "approval"
                          : next,
                    }
                  : t,
              ),
            }
          : s,
      ),
    }));
  }
  return (
    <main className="editor-page" style={personaStyle(persona)}>
      <Link href="/studio" className="back-link">
        <ArrowLeft size={15} />
        Back to your library
      </Link>
      <div className="editor-heading">
        <div>
          <span className="eyebrow">MAKE IT PERSONAL</span>
          <h1>
            {createMode ? "A new perspective" : `The soul of ${persona.name}`}
          </h1>
          <p>A point of view, grounded in what matters.</p>
        </div>
        {createMode ? (
          <ImportPersona />
        ) : data.live ? (
          <ExportPersona personaId={persona.id} />
        ) : null}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!persona.name.trim()) {
            setError("Add a name in the Soul tab before saving.");
            onTab("soul");
            return;
          }
          onSave({
            ...draft,
            persona: {
              ...persona,
              name: persona.name.trim(),
              slug:
                persona.name
                  .trim()
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-") || persona.id,
              values: persona.values.map((v) => v.trim()).filter(Boolean),
              boundaries: persona.boundaries
                .map((b) => b.trim())
                .filter(Boolean),
              version: createMode ? 1 : persona.version + 1,
              updatedAt: new Date().toISOString(),
            },
          });
        }}
      >
        <Tabs
          value={tab}
          onValueChange={(value) => {
            const selected = editorTabs.find((t) => t === value);
            if (selected) onTab(selected);
          }}
        >
          <TabsList variant="line">
            {editorTabs
              .filter((t) => t !== "versions" || (!createMode && data.live))
              .map((t) => (
                <TabsTrigger value={t} key={t}>
                  {t[0].toUpperCase() + t.slice(1)}
                </TabsTrigger>
              ))}
          </TabsList>
          <TabsContent value="soul">
            <div className="editor-surface">
              <div className="editor-avatar">
                {createMode ? (
                  // 015 US5 (#194, R20): the server picks the portrait and colour when
                  // the persona is created (US5-1), so show a neutral placeholder.
                  <Portrait persona={persona} size={72} neutral />
                ) : (
                  <button
                    type="button"
                    aria-label="Change persona avatar"
                    title="Choose next portrait"
                    onClick={() =>
                      change({
                        avatar: {
                          kind: "preset",
                          index:
                            persona.avatar.kind === "preset" &&
                            persona.avatar.index < 5
                              ? persona.avatar.index + 1
                              : 0,
                        },
                      })
                    }
                  >
                    <Portrait persona={persona} size={72} decorative />
                  </button>
                )}
                <div>
                  <h3>Every persona starts with a point of view.</h3>
                  <p>
                    Give yours a name, a voice, and something to stand for.
                    {createMode &&
                      " A portrait and colour are chosen when you save; you can change the portrait afterwards."}
                  </p>
                </div>
              </div>
              <FieldGroup>
                <div className="form-columns">
                  <Field>
                    <FieldLabel htmlFor="persona-name">Name</FieldLabel>
                    <Input
                      id="persona-name"
                      value={persona.name}
                      onChange={(e) => change({ name: e.target.value })}
                      placeholder="e.g. Sage"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="persona-role">
                      One-line identity
                    </FieldLabel>
                    <Input
                      id="persona-role"
                      value={persona.identity}
                      onChange={(e) => change({ identity: e.target.value })}
                      placeholder="e.g. A patient guide to slow thinking"
                      aria-describedby="persona-role-hint"
                    />
                    <FieldDescription id="persona-role-hint">
                      Shown under the name in the library and in chat.
                    </FieldDescription>
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="backstory">
                    Soul &amp; backstory
                  </FieldLabel>
                  <Textarea
                    id="backstory"
                    rows={4}
                    value={persona.backstory}
                    onChange={(e) => change({ backstory: e.target.value })}
                    placeholder="Where this persona comes from and what it cares about."
                    aria-describedby="backstory-hint"
                  />
                  <FieldDescription id="backstory-hint">
                    A few sentences in your own words. The persona speaks from
                    this.
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="values">Core values</FieldLabel>
                  <Input
                    id="values"
                    value={persona.values.join(",")}
                    onChange={(e) =>
                      change({ values: e.target.value.split(",") })
                    }
                    placeholder="e.g. honesty, curiosity, care"
                    aria-describedby="values-hint"
                  />
                  <FieldDescription id="values-hint">
                    Separate values with commas.
                  </FieldDescription>
                </Field>
                <div className="form-columns">
                  {(["warmth", "directness"] as const).map((key) => (
                    <Field key={key}>
                      <FieldLabel htmlFor={key}>
                        {key === "warmth" ? "Warmth" : "Directness"} ·{" "}
                        {persona[key]}
                      </FieldLabel>
                      <input
                        id={key}
                        type="range"
                        min="0"
                        max="100"
                        value={persona[key]}
                        aria-valuetext={toneText(key, persona[key])}
                        onChange={(e) =>
                          change({ [key]: Number(e.target.value) })
                        }
                      />
                      <div className="range-labels">
                        <span>
                          {key === "warmth" ? "Reserved" : "Exploratory"}
                        </span>
                        <span>{key === "warmth" ? "Warm" : "Direct"}</span>
                      </div>
                    </Field>
                  ))}
                </div>
                <Field>
                  <FieldLabel htmlFor="guide">Behavior guide</FieldLabel>
                  <Textarea
                    id="guide"
                    value={persona.voiceGuide}
                    onChange={(e) => change({ voiceGuide: e.target.value })}
                    placeholder="e.g. Asks one question at a time. Short answers, no jargon."
                    aria-describedby="guide-hint"
                  />
                  <FieldDescription id="guide-hint">
                    How the persona should talk and behave in conversation.
                  </FieldDescription>
                </Field>
                {(data.live || createMode) && (
                  <Field>
                    <FieldLabel htmlFor="chat-model">Chat model</FieldLabel>
                    <ModelPicker
                      id="chat-model"
                      value={persona.chatModel}
                      onChange={(chatModel) => change({ chatModel })}
                    />
                  </Field>
                )}
              </FieldGroup>
            </div>
          </TabsContent>
          <TabsContent value="knowledge">
            {data.live ? (
              <KnowledgePanel
                personaId={persona.id}
                initial={data.knowledge}
                uploadMode={uploadMode}
              />
            ) : createMode ? (
              <div className="editor-surface">
                <h3>A grounded perspective starts here.</h3>
                <p>
                  Save {persona.name.trim() || "this persona"} first, then
                  upload documents or add web pages here.
                </p>
              </div>
            ) : (
              <div className="editor-surface">
                <h3>A grounded perspective starts here.</h3>
                <p>
                  Demo records only. Files are not uploaded or processed; newly
                  added sources stay queued.
                </p>
                <button
                  className="upload-area"
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    addFiles(Array.from(e.dataTransfer.files));
                  }}
                >
                  <Upload />
                  <b>Drop knowledge here</b>
                  <span>
                    PDF, text, and Markdown files · or click to browse
                  </span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.txt,.md,.markdown"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addFiles(Array.from(e.target.files ?? []));
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowUrl(!showUrl)}
                >
                  <Plus />
                  URL
                </Button>
                {showUrl && (
                  <div className="flex gap-2">
                    <Input
                      aria-label="Knowledge URL"
                      placeholder="https://example.com/document"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                    />
                    <Button
                      type="button"
                      disabled={!url.trim()}
                      onClick={() => {
                        try {
                          const parsed = new URL(url);
                          if (!["https:", "http:"].includes(parsed.protocol))
                            throw new Error();
                          setDraft((prev) => ({
                            ...prev,
                            knowledge: [
                              ...prev.knowledge,
                              {
                                id: crypto.randomUUID(),
                                personaId: persona.id,
                                title: url,
                                kind: "url",
                                status: "queued",
                                passageCount: 0,
                                createdAt: new Date().toISOString(),
                                version: 1,
                              },
                            ],
                          }));
                          setUrl("");
                          setShowUrl(false);
                        } catch {
                          setError("Enter a valid http or https URL.");
                        }
                      }}
                    >
                      Add demo source
                    </Button>
                  </div>
                )}
                {draft.knowledge
                  .filter((source) => source.status !== "deleted")
                  .map((source) => (
                    <div className="source-row" key={source.id}>
                      <FileText size={18} />
                      <div>
                        <b>{source.title}</b>
                        <small>
                          {source.passageCount} passages · {source.status}
                          {source.error ? ` · ${source.error}` : ""}
                        </small>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={`Remove ${source.title}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            knowledge: prev.knowledge.map((s) =>
                              s.id === source.id
                                ? { ...s, status: "deleted" }
                                : s,
                            ),
                            citations: prev.citations.map((c) =>
                              c.sourceId === source.id
                                ? {
                                    ...c,
                                    status: "removed",
                                    liveChunkAvailable: false,
                                  }
                                : c,
                            ),
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                {!draft.knowledge.length && <p>No knowledge sources yet.</p>}
              </div>
            )}
          </TabsContent>
          <TabsContent value="memory">
            {data.live ? (
              <MemoryPanel personaId={persona.id} personaName={persona.name} />
            ) : (
              <div className="editor-surface">
                <h3>Remember with intention.</h3>
                <p>
                  Private memories stay between you and{" "}
                  {persona.name || "your persona"}. Memories are private in this
                  phase.
                </p>
                <FieldGroup>
                  {(["private"] as const).map((visibility) => (
                    <Field key={visibility}>
                      <FieldLabel htmlFor={`${visibility}-memory`}>
                        Private memory
                      </FieldLabel>
                      <Textarea
                        id={`${visibility}-memory`}
                        rows={5}
                        value={draft.memories
                          .filter(
                            (m) =>
                              m.visibility === visibility &&
                              m.status === "accepted",
                          )
                          .map((m) => m.text)
                          .join("\n")}
                        onChange={(e) => editMemory(visibility, e.target.value)}
                      />
                    </Field>
                  ))}
                </FieldGroup>
              </div>
            )}
          </TabsContent>
          <TabsContent value="tools">
            {data.live ? (
              <ToolsPanel personaId={persona.id} />
            ) : (
              <div className="editor-surface">
                <h3>Useful tools. Thoughtful permissions.</h3>
                <p>
                  Mock MCP sources only. Read actions can run automatically.
                  Write and unknown actions require approval. No external
                  connections are made.
                </p>
                {draft.toolSources.map((source) => (
                  <section key={source.id}>
                    <h3>
                      {source.name}{" "}
                      <Badge variant="outline">Demo · {source.status}</Badge>
                    </h3>
                    <p className="break-all">{source.url}</p>
                    {source.tools.map((tool) => (
                      <div className="tool-setting" key={tool.id}>
                        <span>
                          {tool.name}
                          <small>{tool.description}</small>
                        </span>
                        <select
                          aria-label={`${source.name} · ${tool.name} permission`}
                          value={tool.permission}
                          onChange={(e) =>
                            permission(source.id, tool.id, e.target.value)
                          }
                        >
                          {tool.kind === "read" && (
                            <option value="auto">
                              {PERMISSION_RUNS_WITHOUT_CARD}
                            </option>
                          )}
                          <option value="approval">
                            {PERMISSION_ASKS_FIRST}
                          </option>
                          <option value="off">{PERMISSION_OFF}</option>
                        </select>
                      </div>
                    ))}
                  </section>
                ))}
                {!draft.toolSources.length && (
                  <p>
                    No tool sources yet. Save this persona to connect a real MCP
                    server.
                  </p>
                )}
              </div>
            )}
          </TabsContent>
          <TabsContent value="schedules">
            {data.live ? (
              <SchedulesPanel personaId={persona.id} />
            ) : (
              <div className="editor-surface">
                <h3>Schedules</h3>
                <p>
                  Save this persona first, then put it on a schedule so it can
                  do recurring work while you&apos;re away.
                </p>
              </div>
            )}
          </TabsContent>
          <TabsContent value="boundaries">
            <div className="editor-surface">
              <ShieldCheck size={28} />
              <h3>Some things should never change.</h3>
              <p>
                Hard limits can only be changed by you, never by the persona.
              </p>
              <FieldGroup>
                {persona.boundaries.map((rule, index) => (
                  <Field key={index}>
                    <FieldLabel htmlFor={`boundary-${index}`}>
                      Boundary {index + 1}
                    </FieldLabel>
                    <div className="flex items-start gap-2">
                      <Textarea
                        id={`boundary-${index}`}
                        value={rule}
                        onChange={(e) =>
                          change({
                            boundaries: persona.boundaries.map((b, i) =>
                              i === index ? e.target.value : b,
                            ),
                          })
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={`Remove boundary ${index + 1}`}
                        onClick={() =>
                          change({
                            boundaries: persona.boundaries.filter(
                              (_, i) => i !== index,
                            ),
                          })
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  </Field>
                ))}
              </FieldGroup>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  change({ boundaries: [...persona.boundaries, ""] })
                }
              >
                <Plus />
                Add boundary
              </Button>
            </div>
          </TabsContent>
          {!createMode && data.live && (
            <TabsContent value="versions">
              <VersionsList personaId={persona.id} />
            </TabsContent>
          )}
        </Tabs>
        {error && (
          <p className="form-feedback" role="status">
            {error}
          </p>
        )}
        <div className="editor-actions">
          <span>
            <ShieldCheck size={14} />
            Session preview · Not saved to a server.
          </span>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit">
            Save persona
            <Check />
          </Button>
        </div>
      </form>
      {!createMode && data.live && (
        <DangerZone personaId={persona.id} personaName={data.persona.name} />
      )}
    </main>
  );
}

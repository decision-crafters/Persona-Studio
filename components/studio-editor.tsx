"use client";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  FileText,
  GitBranch,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Persona, Portrait, initialPersonas } from "@/lib/personas";
import { personaContext, personaStyle } from "@/lib/persona-context";
export function PersonaEditor({
  persona,
  onSave,
  onCancel,
}: {
  persona: Persona;
  onSave: (p: Persona) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() => ({ ...persona, values: personaContext(persona).values, guide: personaContext(persona).guide, privateMemory: personaContext(persona).privateMemory, sharedMemory: personaContext(persona).sharedMemory, boundaryRules: personaContext(persona).boundaries, permissions: personaContext(persona).permissions }));
  const [sources, setSources] = useState(personaContext(persona).knowledge);
  const [error, setError] = useState("");
  const importRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [connection, setConnection] = useState("");
  return (
    <main className="editor-page" style={personaStyle(persona)}>
      <button className="back-link" onClick={onCancel}>
        <ArrowLeft size={15} />
        Back to your library
      </button>
      <div className="editor-heading">
        <div>
          <span className="eyebrow">MAKE IT PERSONAL</span>
          <h1>
            {persona.name ? `The soul of ${persona.name}` : "A new perspective"}
          </h1>
          <p>A point of view, grounded in what matters.</p>
        </div>
        <Button variant="outline" onClick={() => importRef.current?.click()}>
          <Upload />
          Import persona.json
        </Button>
        <input
          type="file"
          accept=".json"
          className="hidden"
          ref={importRef}
          onChange={async (e) => {
            try {
              const f = e.target.files?.[0];
              if (!f) return;
              const d = JSON.parse(await f.text());
              if (typeof d.name !== "string" || !d.name.trim())
                throw new Error();
              setDraft({
                ...draft,
                name: d.name,
                summary:
                  typeof d.summary === "string" ? d.summary : draft.summary,
                role: typeof d.role === "string" ? d.role : draft.role,
              });
              setError("Persona imported. Review and save your changes.");
            } catch {
              setError("Please choose valid persona JSON with a name.");
            }
          }}
        />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.name.trim()) {
            setError("Add a name in the Soul tab before saving.");
            return;
          }
          onSave({
            ...draft,
            knowledge: sources,
            boundaryRules: draft.boundaryRules.map(b=>b.trim()).filter(Boolean),
            sources:
              draft.sources +
              Math.max(0, sources.length - (persona.knowledge?.length || 3)),
            evolved: "Just now",
          });
        }}
      >
        <Tabs defaultValue="soul">
          <TabsList variant="line">
            <TabsTrigger value="soul">Soul</TabsTrigger>
            <TabsTrigger value="knowledge">Knowledge</TabsTrigger>
            <TabsTrigger value="memory">Memory</TabsTrigger>
            <TabsTrigger value="tools">Tools</TabsTrigger>
            <TabsTrigger value="boundaries">Boundaries</TabsTrigger>
          </TabsList>
          <TabsContent value="soul">
            <div className="editor-surface">
              <div className="editor-avatar">
                <button
                  type="button"
                  aria-label="Change persona avatar"
                  title="Choose next portrait"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      avatar: ((draft.avatar ?? draft.id) + 1) % 6,
                    })
                  }
                >
                  <Portrait id={draft.avatar ?? draft.id} size={72} />
                </button>
                <div>
                  <h3>Every persona starts with a point of view.</h3>
                  <p>Give yours a name, a voice, and something to stand for.</p>
                </div>
              </div>
              <FieldGroup>
                <div className="form-columns">
                  <Field>
                    <FieldLabel htmlFor="persona-name">Name</FieldLabel>
                    <Input
                      id="persona-name"
                      value={draft.name}
                      onChange={(e) =>
                        setDraft({ ...draft, name: e.target.value })
                      }
                      placeholder="e.g. Sage"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="persona-role">
                      One-line identity
                    </FieldLabel>
                    <Input
                      id="persona-role"
                      value={draft.role}
                      onChange={(e) =>
                        setDraft({ ...draft, role: e.target.value })
                      }
                      placeholder="The strategic thinker"
                    />
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="backstory">Soul & backstory</FieldLabel>
                  <Textarea
                    id="backstory"
                    rows={4}
                    value={draft.summary}
                    onChange={(e) =>
                      setDraft({ ...draft, summary: e.target.value })
                    }
                    placeholder="What makes this persona who they are?"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="values">Core values</FieldLabel>
                  <Input
                    id="values"
                    value={
                      draft.values ?? "Curiosity, clarity, intellectual honesty"
                    }
                    onChange={(e) =>
                      setDraft({ ...draft, values: e.target.value })
                    }
                  />
                </Field>
                <div className="form-columns">
                  {["Warmth", "Directness"].map((t) => (
                    <Field key={t}>
                      <FieldLabel htmlFor={t}>{t}</FieldLabel>
                      <input
                        id={t}
                        type="range"
                        min="0"
                        max="100"
                        value={
                          t === "Warmth"
                            ? (draft.warmth ?? 75)
                            : (draft.directness ?? 60)
                        }
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            [t === "Warmth" ? "warmth" : "directness"]: Number(
                              e.target.value,
                            ),
                          })
                        }
                      />
                      <div className="range-labels">
                        <span>
                          {t === "Warmth" ? "Reserved" : "Exploratory"}
                        </span>
                        <span>{t === "Warmth" ? "Warm" : "Direct"}</span>
                      </div>
                    </Field>
                  ))}
                </div>
                <Field>
                  <FieldLabel htmlFor="guide">Behavior guide</FieldLabel>
                  <Textarea
                    id="guide"
                    value={
                      draft.guide ??
                      "Ask thoughtful questions. Cite your sources. Be open about uncertainty, and challenge assumptions with kindness."
                    }
                    onChange={(e) =>
                      setDraft({ ...draft, guide: e.target.value })
                    }
                  />
                </Field>
              </FieldGroup>
            </div>
          </TabsContent>
          <TabsContent value="knowledge">
            <div className="editor-surface">
              <h3>A grounded perspective starts here.</h3>
              <p>In this preview, added sources are shown as demo records.</p>
              <button
                type="button"
                className="upload-area"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  setSources([
                    ...sources,
                    ...Array.from(e.dataTransfer.files).map((f) => f.name),
                  ]);
                }}
              >
                <Upload />
                <b>Drop knowledge here</b>
                <span>PDF, text, and Markdown files · or click to browse</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) =>
                  setSources([
                    ...sources,
                    ...Array.from(e.target.files || []).map((f) => f.name),
                  ])
                }
              />
              <div className="flex flex-wrap gap-2">
                {["Notion", "Google Drive", "URL", "MCP server"].map((s) => (
                  <Button
                    key={s}
                    type="button"
                    variant="outline"
                    onClick={() => setConnection(s)}
                  >
                    <Plus />
                    {s}
                  </Button>
                ))}
              </div>
              {connection && (
                <div className="flex gap-2">
                  <Input
                    aria-label={`${connection} source`}
                    placeholder={`${connection} URL or source name`}
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                  <Button
                    type="button"
                    disabled={!url.trim()}
                    onClick={() => {
                      setSources([...sources, `${connection}: ${url}`]);
                      setUrl("");
                      setConnection("");
                    }}
                  >
                    Add demo source
                  </Button>
                </div>
              )}
              {sources.map((s, i) => (
                <div className="source-row" key={i}>
                  <FileText size={18} />
                  <div>
                    <b>{s}</b>
                    <small>
                      {i < 3
                        ? "48 chunks · Synced 2 hours ago"
                        : "0 chunks · Demo source added"}
                    </small>
                  </div>
                  <Check size={15} />
                </div>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="memory">
            <div className="editor-surface">
              <h3>Remember with intention.</h3><p>Private memories stay between you and {draft.name}. Shared memories are visible to participants in group rooms.</p>
              <FieldGroup><Field><FieldLabel htmlFor="private-memory">Private memory</FieldLabel><Textarea id="private-memory" rows={5} value={draft.privateMemory} onChange={e=>setDraft({...draft,privateMemory:e.target.value})}/><small>Never included in shared room memory.</small></Field><Field><FieldLabel htmlFor="shared-memory">Shared memory</FieldLabel><Textarea id="shared-memory" rows={5} value={draft.sharedMemory} onChange={e=>setDraft({...draft,sharedMemory:e.target.value})}/><small>Available to the personas in this persona&apos;s rooms.</small></Field></FieldGroup>
            </div>
          </TabsContent>
          <TabsContent value="tools">
            <div className="editor-surface">
              <h3>Useful tools. Thoughtful permissions.</h3>
              <p>
                Read actions can run automatically. Write actions always need
                you.
              </p>
              {Object.keys(draft.permissions).map((t, i) => (
                <div className="tool-setting" key={t}>
                  <span>
                    {t}
                    <small>MCP server · Connected in demo</small>
                  </span>
                  <select
                    aria-label={`${t} permission`}
                    value={
                      draft.permissions?.[t] ??
                      (i < 3 ? "Read-only auto" : "Write needs approval")
                    }
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        permissions: {
                          ...draft.permissions,
                          [t]: e.target.value,
                        },
                      })
                    }
                  >
                    <option>Read-only auto</option>
                    <option>Write needs approval</option>
                    <option>Disabled</option>
                  </select>
                </div>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="boundaries">
            <div className="editor-surface">
              <ShieldCheck size={28} />
              <h3>Some things should never change.</h3>
              <p>
                Hard limits can only be changed by you, never by the persona.
              </p>
              <FieldGroup>{draft.boundaryRules.map((rule,index)=><Field key={index}><FieldLabel htmlFor={`boundary-${index}`}>Boundary {index+1}</FieldLabel><div className="flex items-start gap-2"><Textarea id={`boundary-${index}`} value={rule} onChange={e=>setDraft({...draft,boundaryRules:draft.boundaryRules.map((r,i)=>i===index?e.target.value:r)})}/><Button type="button" variant="ghost" aria-label={`Remove boundary ${index+1}`} onClick={()=>setDraft({...draft,boundaryRules:draft.boundaryRules.filter((_,i)=>i!==index)})}>Remove</Button></div></Field>)}</FieldGroup>
              <Button type="button" variant="outline" onClick={()=>setDraft({...draft,boundaryRules:[...draft.boundaryRules,'']})}><Plus/>Add boundary</Button>
              <Textarea
                aria-label="Additional boundaries"
                placeholder="Add another boundary…"
                value={draft.extraBoundary ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, extraBoundary: e.target.value })
                }
              />
            </div>
          </TabsContent>
        </Tabs>
        {error && (
          <p className="form-feedback" role="status">
            {error}
          </p>
        )}
        <div className="editor-actions">
          <span>
            <ShieldCheck size={14} />
            You’re always in control.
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
    </main>
  );
}
export function EvolutionReview({
  persona,
  onNotify,
}: {
  persona: Persona;
  onNotify: (s: string) => void;
}) {
  const [status, setStatus] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [texts, setTexts] = useState([
    "I balance strategic thinking with practical, small-scale experiments. I look for evidence before recommending a direction.",
    "I make room for unexpected perspectives and use creative constraints to turn ideas into tangible possibilities.",
  ]);
  const [version, setVersion] = useState("v1.3");
  const [preview, setPreview] = useState<number | null>(null);
  return (
    <main className="editor-page" style={personaStyle(persona)}>
      <div className="eyebrow">
        <Sparkles size={12} /> GROWTH, WITH YOUR GUIDANCE
      </div>
      <div className="editor-heading">
        <div>
          <h1>A soul is a work in progress.</h1>
          <p>
            Review what your personas are learning. You decide what becomes part
            of them.
          </p>
        </div>
        <Badge variant="secondary">
          {2 - Object.keys(status).length} to review
        </Badge>
      </div>
      <div className="evolution-list">
        {[0, 1].map((id) => (
          <article className="evolution-proposal" key={id} style={personaStyle(id===0?persona:initialPersonas[2])}>
            <header>
              <Portrait id={id === 0 ? persona.id : 2} size={38} />
              <div>
                <h3>
                  {id === 0 ? persona.name || "Sage" : "Nova"}{" "}
                  <span>· Proposed soul update</span>
                </h3>
                <small>
                  Learned from 3 conversations and 2 knowledge sources
                </small>
              </div>
              <Badge variant="outline">{status[id] || "Needs review"}</Badge>
            </header>
            <h4>
              {id === 0
                ? "From big-picture thinking to evidence-led action"
                : "Make creative exploration more actionable"}
            </h4>
            <div className="soul-diff">
              <div>
                <small>BEFORE</small>
                <p>
                  −{" "}
                  {id === 0
                    ? "I focus on the big picture and help people see strategic possibilities."
                    : "I explore unexpected ideas and encourage thinking beyond the familiar."}
                </p>
              </div>
              <div>
                <small>PROPOSED</small>
                {editing === id ? (
                  <Textarea
                    aria-label="Edit proposed soul"
                    value={texts[id]}
                    onChange={(e) =>
                      setTexts((t) =>
                        t.map((v, i) => (i === id ? e.target.value : v)),
                      )
                    }
                  />
                ) : (
                  <p>+ {texts[id]}</p>
                )}
              </div>
            </div>
            <details className="evidence">
              <summary>
                <BookEvidence />
                Evidence behind this change <span>[1] [2]</span>
              </summary>
              <p>
                [1] Customer discovery insights · PDF: Customers prefer small,
                measurable experiments over broad strategic plans.
              </p>
              <p>
                [2] The thinking room · Conversation: The team agreed to
                validate assumptions before scaling.
              </p>
            </details>
            <Button variant="outline" size="sm" aria-expanded={preview===id} onClick={()=>setPreview(preview===id?null:id)}>{preview===id?'Hide reply preview':'Preview this change'}</Button>
            {preview===id&&<section className="evolution-preview" aria-label="Before and after sample reply"><Badge variant="secondary">Illustrative demo · Not a live model</Badge><h4>Same question. A different perspective.</h4><p>“How should we approach our next product chapter?”</p><div className="soul-diff"><div><small>BEFORE · CURRENT SOUL</small><p>{id===0?'I’d step back and consider the big picture. What strategic opportunity could define our next chapter? Explore the possibilities before narrowing your direction.':'Let’s look at this sideways. What if our product felt like a place to explore rather than a set of tasks? Imagine a few surprising directions.'}</p></div><div><small>AFTER · PROPOSED SOUL</small><p>{id===0?'Let’s turn the strategic opportunity into a small test: interview five customers, prototype one core improvement, and agree on a success signal before expanding.':'Let’s sketch three unexpected onboarding concepts under one constraint: each must help a customer reach value in a minute. Test the strongest idea with five people.'}</p></div></div><small>Preview uses the original proposed direction. If you edit the proposal, this illustrative sample is not regenerated.</small></section>}
            {!status[id] && (
              <footer>
                <Button
                  size="sm"
                  onClick={() => {
                    setStatus((s) => ({ ...s, [id]: "Approved" }));
                    setVersion("v1.4");
                    onNotify("Soul evolution approved");
                  }}
                >
                  <Check />
                  Approve
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditing(editing === id ? null : id)}
                >
                  {editing === id ? "Done editing" : "Edit proposal"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setStatus((s) => ({ ...s, [id]: "Rejected" }))}
                >
                  Reject
                </Button>
              </footer>
            )}
          </article>
        ))}
      </div>
      <section className="version-history">
        <h2>
          <GitBranch size={19} />A history of becoming
        </h2>
        {["v1.4", "v1.3", "v1.2", "v1.1"].map((v, i) => (
          <div key={v}>
            <span className="timeline-dot" />
            <div>
              <b>
                Soul {v}
                {version === v && <Badge variant="secondary">Current</Badge>}
              </b>
              <p>
                {
                  [
                    "Evidence-led thinking",
                    "More thoughtful questions",
                    "A clearer, warmer voice",
                    "The first chapter",
                  ][i]
                }{" "}
                · {i === 0 ? "Today" : `${i + 1} days ago`}
              </p>
            </div>
            {version !== v && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setVersion(v);
                  onNotify(`Soul rolled back to ${v} in this preview`);
                }}
              >
                Roll back
              </Button>
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
function BookEvidence() {
  return <FileText size={14} />;
}

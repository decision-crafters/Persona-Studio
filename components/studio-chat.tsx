"use client";
import { useEffect, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Lock,
  PanelRight,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Message, MessageContent } from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
} from "@/components/ui/message-scroller";
import {
  Persona,
  Portrait,
  initialPersonas,
  initialRooms,
} from "@/lib/personas";
const sources = [
  {
    title: "Q3 strategy & roadmap",
    type: "Notion",
    snippet:
      "Our next chapter prioritizes deeper customer understanding, a focused core experience, and sustainable growth.",
  },
  {
    title: "Customer discovery insights",
    type: "PDF",
    snippet:
      "18 customer interviews highlighted clarity and reliable workflows as the strongest drivers of retention.",
  },
  {
    title: "Product principles",
    type: "Web",
    snippet:
      "Build fewer things, better. Every feature should serve a clear and validated customer need.",
  },
];
function Citation({ index }: { index: number }) {
  return (
    <span className="citation">
      <button aria-label={`Source ${index}: ${sources[index - 1].title}`}>
        [{index}]
      </button>
      <span className="citation-preview">
        <small>
          {sources[index - 1].type} · Source {index}
        </small>
        <b>{sources[index - 1].title}</b>
        <span>{sources[index - 1].snippet}</span>
      </span>
    </span>
  );
}
type Turn = { name: string; text: string; id: number; citations?: boolean };
export function ChatView({
  persona,
  group,
  room,
  onEdit,
}: {
  persona: Persona;
  group: boolean;
  room: (typeof initialRooms)[number];
  onEdit: () => void;
}) {
  const [messages, setMessages] = useState<Turn[]>([
    {
      name: "You",
      id: -1,
      text: group
        ? "How should we approach our next product chapter?"
        : "I’m thinking about our next product chapter. Where should we focus?",
    },
    {
      name: group ? "Sage" : persona.name,
      id: group ? 0 : persona.id,
      text: "I’d start with a simple question: what are we uniquely positioned to do well? Looking at the Q3 roadmap, there’s a clear opportunity to go deeper rather than wider.",
      citations: true,
    },
    {
      name: group ? "Atlas" : persona.name,
      id: group ? 1 : persona.id,
      text: "The customer research reinforces that direction. People aren’t asking for more features — they’re asking for a clearer, more reliable core experience. Let’s choose one problem worth solving exceptionally well.",
      citations: true,
    },
  ]);
  const [input, setInput] = useState("");
  const [context, setContext] = useState(false);
  const [mode, setMode] = useState(
    room.mode === "Round-robin" ? "Round-robin" : "You direct (@mention)",
  );
  const [running, setRunning] = useState(false);
  const [turns, setTurns] = useState(7);
  const [streaming, setStreaming] = useState(false);
  const [approval, setApproval] = useState("");
  const [memory, setMemory] = useState(false);
  useEffect(() => {
    if (!group || mode !== "Autonomous" || !running || input || turns >= 20)
      return;
    const timer = setTimeout(() => {
      const p = initialPersonas[room.members[turns % room.members.length] % 6];
      setMessages((m) => [
        ...m,
        {
          name: p.name,
          id: p.id,
          text: [
            "I’d challenge us to make that measurable. What would success look like for a customer after the first week?",
            "One pattern from the research: trust is built through small, consistent experiences. Let’s start there.",
            "We could test this with a small cohort before committing to a broader rollout.",
          ][turns % 3],
          citations: true,
        },
      ]);
      setTurns((t) => t + 1);
    }, 3500);
    return () => clearTimeout(timer);
  }, [group, mode, running, input, turns, room.members]);
  function send() {
    if (!input.trim() || streaming) return;
    const text = input;
    setInput("");
    setMessages((m) => [...m, { name: "You", id: -1, text }]);
    setStreaming(true);
    const mentioned = initialPersonas.find((p) =>
      text.toLowerCase().includes("@" + p.name.toLowerCase()),
    );
    const p = group
      ? mentioned ||
        initialPersonas[room.members[messages.length % room.members.length] % 6]
      : persona;
    const answer = `That’s a useful direction to explore. Based on the customer research, I’d frame “${text.replace(/@\w+/g, "").slice(0, 90).trim()}” as a testable hypothesis. Start with a small experiment, define what we want to learn, and let the evidence guide our next step.`;
    let i = 0;
    setMessages((m) => [...m, { name: p.name, id: p.id, text: "" }]);
    const timer = setInterval(() => {
      i += 7;
      setMessages((m) =>
        m.map((v, n) =>
          n === m.length - 1
            ? { ...v, text: answer.slice(0, i), citations: i >= answer.length }
            : v,
        ),
      );
      if (i >= answer.length) {
        clearInterval(timer);
        setStreaming(false);
        if (group && mode === "Round-robin") {
          setMessages((m) => [
            ...m,
            ...room.members
              .filter((id) => id !== p.id)
              .map((id) => ({
                name: initialPersonas[id % 6].name,
                id,
                text: "Building on that perspective, I would test the riskiest assumption first. The discovery research suggests a small customer cohort can give us a useful signal before we commit.",
                citations: true,
              })),
          ]);
        }
      }
    }, 20);
  }
  return (
    <main className="chat-layout">
      <div className="chat-main">
        <header className="chat-header">
          <div className="flex items-center gap-3">
            {group ? (
              <span className="room-symbol">
                <Users size={21} />
              </span>
            ) : (
              <Portrait id={persona.avatar ?? persona.id} size={42} />
            )}
            <div>
              <h1>{group ? room.name : persona.name}</h1>
              <p>
                {group
                  ? `${room.members.length} personas · A shared perspective`
                  : persona.role}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {group ? (
              <select
                aria-label="Conversation mode"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  setRunning(e.target.value === "Autonomous");
                }}
              >
                {["You direct (@mention)", "Round-robin", "Autonomous"].map(
                  (m) => (
                    <option key={m}>{m}</option>
                  ),
                )}
              </select>
            ) : (
              <Button variant="ghost" size="sm" onClick={onEdit}>
                Edit persona
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                group ? "Shared room memory" : "Toggle persona context"
              }
              onClick={() =>
                group ? setMemory(!memory) : setContext(!context)
              }
            >
              <PanelRight />
            </Button>
          </div>
        </header>
        {group && mode === "Autonomous" && (
          <div className="autonomous-bar">
            <span className="status-dot" />
            <b>{turns}/20 turns</b>
            <div className="budget-meter">
              <span style={{ width: `${turns * 5}%` }} />
            </div>
            <small>{turns * 320} / 6,400 tokens</small>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={running ? "Pause" : "Resume"}
              onClick={() => setRunning(!running)}
            >
              {running ? <Pause /> : <Play />}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Stop autonomous conversation"
              onClick={() => {
                setRunning(false);
                setMode("You direct (@mention)");
              }}
            >
              <Square />
            </Button>
            <span className="pause-note">
              {input ? "Paused while you type" : "Personas pause when you type"}
            </span>
          </div>
        )}
        <MessageScrollerProvider>
          <MessageScroller>
            <MessageScrollerViewport>
              <MessageScrollerContent className="transcript">
                <div className="chat-date">TODAY · A NEW PERSPECTIVE</div>
                {messages.map((m, i) => (
                  <Message key={i}>
                    <span className="chat-avatar">
                      {m.id === -1 ? (
                        <span className="profile-avatar">JD</span>
                      ) : (
                        <Portrait id={m.id} size={34} />
                      )}
                    </span>
                    <MessageContent>
                      <div className="message-name">
                        {m.name}
                        <span>
                          {m.id === -1 ? "You" : "Persona"} ·{" "}
                          {i < 3 ? "10:42 AM" : "Just now"}
                        </span>
                      </div>
                      <Bubble variant="ghost">
                        <BubbleContent>
                          <p>
                            {m.text}
                            {m.citations && (
                              <>
                                {" "}
                                <Citation index={(i % 2) + 1} />
                              </>
                            )}
                            {streaming && i === messages.length - 1 && (
                              <span className="stream-cursor" />
                            )}
                          </p>
                        </BubbleContent>
                      </Bubble>
                      {i === 1 && (
                        <details className="tool-call">
                          <summary>
                            <BookOpen size={14} />
                            Searched Notion: “Q3 roadmap”
                            <ChevronDown size={14} />
                          </summary>
                          <p>
                            Found 3 relevant sections in Q3 strategy & roadmap.
                            Read-only access · 0.8s
                          </p>
                        </details>
                      )}
                      {i === 2 && (
                        <div className="approval-card">
                          <div>
                            <ShieldCheck size={17} />
                            <b>{approval || "Your approval is needed"}</b>
                          </div>
                          <p>
                            {approval
                              ? "No other write actions will run without your approval."
                              : "Create a “Next chapter: discovery plan” page in your Notion workspace."}
                          </p>
                          {!approval && (
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                onClick={() =>
                                  setApproval(
                                    "Approved · Demo action completed",
                                  )
                                }
                              >
                                <Check />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setApproval("Skipped · No changes made")
                                }
                              >
                                Skip
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </MessageContent>
                  </Message>
                ))}
              </MessageScrollerContent>
            </MessageScrollerViewport>
          </MessageScroller>
        </MessageScrollerProvider>
        <div className="composer-wrap">
          {group && input.includes("@") && (
            <div className="mention-options">
              {initialPersonas
                .filter(
                  (p) =>
                    room.members.includes(p.id) &&
                    p.name
                      .toLowerCase()
                      .startsWith(input.split("@").pop()!.toLowerCase()),
                )
                .map((p) => (
                  <button
                    key={p.id}
                    onClick={() =>
                      setInput(input.replace(/@[^@]*$/, "@" + p.name + " "))
                    }
                  >
                    <Portrait id={p.id} size={24} />
                    {p.name}
                    <small>{p.role}</small>
                  </button>
                ))}
            </div>
          )}
          <div className="composer">
            <textarea
              aria-label="Message"
              placeholder={
                group
                  ? "Bring a thought. @mention a persona."
                  : `A thought, a question, a new perspective…`
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <div className="composer-bottom">
              <span>
                <ShieldCheck size={13} />
                Grounded in your knowledge
              </span>
              <Button
                size="icon-sm"
                disabled={!input.trim() || streaming}
                aria-label="Send message"
                onClick={send}
              >
                <ArrowUp />
              </Button>
            </div>
          </div>
          <p className="composer-footnote">
            {group
              ? "Every perspective has a source. You’re in control."
              : "Thoughtful, not infallible. Follow the sources and trust your judgment."}{" "}
            · Simulated chat
          </p>
        </div>
      </div>
      {(context || memory) && (
        <aside className="context-panel">
          <header>
            <h2>{memory ? "Shared room memory" : "Persona context"}</h2>
            <button
              aria-label="Close context"
              onClick={() => {
                setContext(false);
                setMemory(false);
              }}
            >
              <X size={17} />
            </button>
          </header>
          {memory ? (
            <div className="context-body">
              <Badge variant="secondary">Shared with all personas</Badge>
              <h3>What we know together</h3>
              <p>Focus on a clearer, more reliable core experience.</p>
              <p>
                Validate assumptions through customer discovery before expanding
                scope.
              </p>
              <small>Visible to everyone in this room.</small>
            </div>
          ) : (
            <Tabs defaultValue="soul">
              <TabsList variant="line">
                <TabsTrigger value="soul">Soul</TabsTrigger>
                <TabsTrigger value="knowledge">Knowledge</TabsTrigger>
                <TabsTrigger value="memory">Memory</TabsTrigger>
                <TabsTrigger value="tools">Tools</TabsTrigger>
              </TabsList>
              <TabsContent value="soul" className="context-body">
                <Portrait id={persona.avatar ?? persona.id} size={64} />
                <h3>{persona.name}</h3>
                <p>{persona.summary}</p>
                <h4>GUIDING VALUES</h4>
                <div className="flex flex-wrap gap-2">
                  {(
                    persona.values || "Curiosity, Clarity, Intellectual honesty"
                  )
                    .split(",")
                    .map((v) => (
                      <Badge key={v} variant="secondary">
                        {v.trim()}
                      </Badge>
                    ))}
                </div>
                <h4>VOICE</h4>
                <p>
                  {persona.guide ||
                    "Warm, considered, and direct. Asks the question behind the question."}
                </p>
                <Button variant="outline" onClick={onEdit}>
                  Edit soul
                </Button>
              </TabsContent>
              <TabsContent value="knowledge" className="context-body">
                {sources.map((s) => (
                  <div className="source-row" key={s.title}>
                    <FileText size={18} />
                    <div>
                      <b>{s.title}</b>
                      <small>{s.type} · Synced 2 hours ago</small>
                    </div>
                    <Check size={13} />
                  </div>
                ))}
              </TabsContent>
              <TabsContent value="memory" className="context-body">
                <h4>PRIVATE MEMORIES</h4>
                <p>
                  <Lock size={13} /> You prefer thoughtful answers over quick
                  suggestions.
                </p>
                <h4>
                  ROOM MEMORIES <Badge variant="secondary">Shared</Badge>
                </h4>
                <p>
                  The team values focused experiments and customer evidence.
                </p>
              </TabsContent>
              <TabsContent value="tools" className="context-body">
                {[
                  "Search Notion",
                  "Read documents",
                  "Search the web",
                  "Create Notion pages",
                ].map((t, i) => (
                  <label className="tool-setting" key={t}>
                    <span>
                      {t}
                      <small>
                        {i === 3
                          ? "Write · Approval required"
                          : "Read-only · Auto allowed"}
                      </small>
                    </span>
                    <Switch defaultChecked aria-label={t} />
                  </label>
                ))}
              </TabsContent>
            </Tabs>
          )}
        </aside>
      )}
    </main>
  );
}

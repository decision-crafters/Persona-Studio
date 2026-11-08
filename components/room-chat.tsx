"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  PanelRight,
  Pause,
  Play,
  ShieldCheck,
  Square,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Message, MessageContent } from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
} from "@/components/ui/message-scroller";
import { Portrait } from "@/lib/personas";
import type {
  Persona,
  PersonaData,
  Room,
  RoomTurn,
  CitationDTO,
} from "@/lib/types";
import { personaStyle } from "@/lib/persona-context";
import { makeRoomTurn } from "@/lib/mock-data";
import { PersonaContextPanel } from "./persona-context-panel";

export function RoomChat({
  persona,
  personas,
  records,
  initialTurns,
  room,
  onEdit,
}: {
  persona: Persona;
  personas: Persona[];
  records: Record<string, PersonaData>;
  initialTurns: RoomTurn[];
  room: Room;
  onEdit: (p: Persona) => void;
}) {
  const group = true;
  const members = group
    ? room.members
        .map((id) => personas.find((p) => p.id === id))
        .filter((p): p is Persona => !!p)
    : [persona];
  const first = members[0] ?? persona;
  const second = members[1] ?? first;
  const requester =
    members.find((p) =>
      records[p.id].toolSources.some((s) =>
        s.tools.some((t) => t.kind === "write" && t.permission !== "off"),
      ),
    ) ?? first;
  const requestedTool = records[requester.id].toolSources
    .flatMap((s) => s.tools)
    .find((t) => t.kind === "write" && t.permission !== "off")?.name;
  const makeTurn = (p: Persona, text = records[p.id].mockReply): RoomTurn =>
    makeRoomTurn(records[p.id], text);
  const [messages, setMessages] = useState<RoomTurn[]>(initialTurns);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState(
    room.mode === "Round-robin" ? "Round-robin" : "You direct (@mention)",
  );
  const [running, setRunning] = useState(false);
  const [turns, setTurns] = useState(0);
  const [streaming, setStreaming] = useState(false);
  const [approval, setApproval] = useState("");
  const [panelPersona, setPanelPersona] = useState(persona);
  const [panel, setPanel] = useState<"context" | "shared" | null>(null);
  const [source, setSource] = useState<CitationDTO | null>(null);
  const streamTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pending = !!requestedTool && !approval;
  const nextSpeaker = members[turns % members.length] ?? first;
  const runBlocked = pending || !!input || streaming || turns >= 20;
  useEffect(
    () => () => {
      if (streamTimer.current) clearInterval(streamTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!group || mode !== "Autonomous" || !running || runBlocked) return;
    const timer = setTimeout(() => {
      const p = members[turns % members.length] ?? first;
      setMessages((m) => [...m, makeTurn(p)]);
      setTurns((t) => t + 1);
    }, 3500);
    return () => clearTimeout(timer);
  }, [group, mode, running, runBlocked, turns, room.members, personas]);
  function showPersona(p: Persona) {
    setPanelPersona(p);
    setSource(null);
    setPanel("context");
  }
  function openSource(p: Persona, s: CitationDTO) {
    setPanelPersona(p);
    setSource(s);
    setPanel("context");
  }
  function resolveApproval(result: string) {
    setApproval(result);
    setRunning(false);
  }
  function send() {
    if (!input.trim() || streaming) return;
    const text = input.trim();
    setInput("");
    setRunning(false);
    setStreaming(true);
    const mentioned = members.find((p) =>
      text.toLowerCase().includes("@" + p.name.toLowerCase()),
    );
    const p = group ? (mentioned ?? nextSpeaker) : persona;
    const answer = `${records[p.id].mockReply} For “${text.replace(/@\w+/g, "").slice(0, 90).trim()}”, I’d use that as our starting point and review what we learn before committing further.`;
    const replyIndex = messages.length + 1;
    setMessages((m) => [
      ...m,
      { name: "You", id: "user", text },
      { name: p.name, id: p.id, text: "" },
    ]);
    let i = 0;
    streamTimer.current = setInterval(() => {
      i += 7;
      setMessages((m) =>
        m.map((v, n) =>
          n === replyIndex
            ? {
                ...v,
                text: answer.slice(0, i),
                citation:
                  i >= answer.length ? records[p.id].citations[0] : undefined,
              }
            : v,
        ),
      );
      if (i >= answer.length) {
        if (streamTimer.current) clearInterval(streamTimer.current);
        setStreaming(false);
        if (group && mode === "Round-robin")
          setMessages((m) => [
            ...m,
            ...members
              .filter((member) => member.id !== p.id)
              .map((member) => makeTurn(member)),
          ]);
      }
    }, 20);
  }
  const prompt = !group
    ? `Ask ${persona.name} a question…`
    : mode === "Autonomous"
      ? "Intervene in the discussion… Typing pauses the run."
      : mode === "Round-robin"
        ? "Ask the whole room… Each persona will take a turn."
        : "Bring a thought. @mention a persona to lead.";
  return (
    <main className="chat-layout" style={personaStyle(group ? first : persona)}>
      <div className="chat-main">
        <header className="chat-header">
          <div className="flex items-center gap-3">
            {group ? (
              <span className="room-symbol">
                <Users size={21} />
              </span>
            ) : (
              <Portrait persona={persona} size={42} />
            )}
            <div>
              <h1>{group ? room.name : persona.name}</h1>
              <p>
                {group
                  ? `${members.length} distinct perspectives · One shared conversation`
                  : persona.identity}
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
              <Button variant="ghost" size="sm" onClick={() => onEdit(persona)}>
                Edit persona
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                group ? "Shared room memory" : "Toggle persona context"
              }
              onClick={() => {
                setSource(null);
                setPanel(panel ? null : group ? "shared" : "context");
                setPanelPersona(persona);
              }}
            >
              <PanelRight />
            </Button>
          </div>
        </header>
        {group && (
          <div className="room-participants" aria-label="Room participants">
            {members.map((p) => (
              <button
                key={p.id}
                style={personaStyle(p)}
                onClick={() => showPersona(p)}
                aria-label={`View ${p.name} context`}
              >
                <Portrait persona={p} size={26} decorative />
                <span>{p.name}</span>
                <small>{p.identity}</small>
              </button>
            ))}
          </div>
        )}
        {group && mode === "Autonomous" && (
          <div className="autonomous-bar" role="status">
            <span className="status-dot" />
            <b>{turns}/20 turns</b>
            <small>{turns * 320} / 6,400 tokens</small>
            <span className="next-speaker" style={personaStyle(nextSpeaker)}>
              <Portrait persona={nextSpeaker} size={24} />
              {turns >= 20 ? "Run complete" : `Up next: ${nextSpeaker.name}`}
            </span>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={running && !runBlocked ? "Pause" : "Resume"}
              disabled={pending || streaming || turns >= 20}
              onClick={() => setRunning(!running)}
            >
              {running && !runBlocked ? <Pause /> : <Play />}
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
              {pending
                ? `Paused · Waiting for approval for ${requester.name}`
                : input
                  ? "Paused while you type"
                  : streaming
                    ? "Paused while replying"
                    : turns >= 20
                      ? "Turn budget reached"
                      : running
                        ? "Personas are taking turns"
                        : "Paused · Resume when ready"}
            </span>
          </div>
        )}
        <MessageScrollerProvider>
          <MessageScroller>
            <MessageScrollerViewport>
              <MessageScrollerContent className="transcript">
                <div className="chat-date">
                  TODAY ·{" "}
                  {group
                    ? "DIFFERENT VOICES, SHARED GROUND"
                    : "A NEW PERSPECTIVE"}
                </div>
                {messages.map((m, i) => {
                  const speaker =
                    personas.find((p) => p.id === m.id) ?? persona;
                  return (
                    <Message
                      key={i}
                      className={
                        m.id === "user" ? "human-message" : "persona-message"
                      }
                      style={
                        m.id === "user" ? undefined : personaStyle(speaker)
                      }
                    >
                      <span className="chat-avatar">
                        {m.id === "user" ? (
                          <span className="profile-avatar">You</span>
                        ) : (
                          <button
                            aria-label={`View ${m.name} context`}
                            onClick={() => showPersona(speaker)}
                          >
                            <Portrait persona={speaker} size={34} decorative />
                          </button>
                        )}
                      </span>
                      <MessageContent>
                        <div className="message-name">
                          {m.name}
                          <span>
                            {m.id === "user" ? "You" : speaker.identity} ·{" "}
                            {i < 3 ? "10:42 AM" : "Just now"}
                          </span>
                        </div>
                        <Bubble variant="ghost">
                          <BubbleContent>
                            <p>
                              {m.text}
                              {m.citation && (
                                <span className="citation">
                                  <button
                                    aria-label={`Source: ${m.citation.sourceTitle}`}
                                    onClick={() =>
                                      openSource(speaker, m.citation!)
                                    }
                                  >
                                    [1]
                                  </button>
                                </span>
                              )}
                              {streaming && i === messages.length - 1 && (
                                <span className="stream-cursor" />
                              )}
                            </p>
                          </BubbleContent>
                        </Bubble>
                        {m.approval && (
                          <div
                            className="approval-card"
                            style={personaStyle(requester)}
                          >
                            <div>
                              <ShieldCheck size={17} />
                              <b>
                                {approval ||
                                  `${requester.name} requests your approval`}
                              </b>
                            </div>
                            <p>
                              <strong>{requester.name}</strong> wants to use{" "}
                              {requestedTool} to create “Next chapter: discovery
                              plan”.
                            </p>
                            <small>
                              {pending && mode === "Autonomous"
                                ? "Autonomous run is paused. No action will execute until approved."
                                : "Write action · Explicit approval required · Simulated tool"}
                            </small>
                            {!approval && (
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    resolveApproval(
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
                                    resolveApproval("Skipped · No changes made")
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
                  );
                })}
              </MessageScrollerContent>
            </MessageScrollerViewport>
          </MessageScroller>
        </MessageScrollerProvider>
        <div className="composer-wrap">
          {group && mode === "You direct (@mention)" && input.includes("@") && (
            <div className="mention-options">
              {members
                .filter((p) =>
                  p.name
                    .toLowerCase()
                    .startsWith(input.split("@").pop()!.toLowerCase()),
                )
                .map((p) => (
                  <button
                    key={p.id}
                    style={personaStyle(p)}
                    onClick={() =>
                      setInput(input.replace(/@[^@]*$/, "@" + p.name + " "))
                    }
                  >
                    <Portrait persona={p} size={24} />
                    {p.name}
                    <small>{p.identity}</small>
                  </button>
                ))}
            </div>
          )}
          <div className="composer">
            <textarea
              aria-label="Message"
              placeholder={prompt}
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
                {group
                  ? mode === "Autonomous"
                    ? "You can intervene at any time"
                    : mode === "Round-robin"
                      ? "Everyone gets a turn"
                      : "Choose a voice with @mention"
                  : "Grounded in your knowledge"}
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
            Every perspective has a source. You’re in control. · Simulated chat
          </p>
        </div>
      </div>
      {panel && (
        <PersonaContextPanel
          data={records[panelPersona.id]}
          citation={source}
          shared={panel === "shared"}
          onClose={() => {
            setPanel(null);
            setSource(null);
          }}
          onCitation={(s) => setSource(s)}
          onBack={() => setSource(null)}
          onEdit={() => onEdit(panelPersona)}
        />
      )}
    </main>
  );
}

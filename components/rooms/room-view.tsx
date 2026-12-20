"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, PanelRight, Square, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ToolDecision } from "@/lib/tool-calls";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { MessageItem } from "@/components/chat/message-item";
import { useStudio } from "@/components/studio-provider";
import { toViewMessage } from "@/lib/chat/to-view";
import { toolCallsFromMessages } from "@/lib/chat/tool-view";
import { useRoomTurn } from "@/lib/chat/use-room-turn";
import { FINISH_POLL_MS, finishingStep } from "@/lib/chat/room-round-lock";
import {
  ROUND_POLL_MS,
  roundText,
  type SlotSummary,
} from "@/lib/chat/room-round-view";
import type { CitationPartData, PersonaUIMessage } from "@/lib/chat/types";
import type { Persona } from "@/lib/types";
import { Portrait } from "@/lib/personas";
import { PersonaContextPanel } from "@/components/persona-context-panel";
import { roomSwitchWord } from "@/lib/tool-permission-words";
import { RoomSidePanel, type RoomPanelTab } from "./room-side-panel";
import {
  decideRoomRunApproval,
  roomRunTyping,
} from "@/lib/server/actions/room-runs";
import { slotReady, type Slot } from "@/lib/server/rooms/speakers";
import type { RoomDetail } from "@/lib/server/rooms/service";
import type {
  OutcomeDraftDTO,
  OutcomeRevisionDTO,
} from "@/lib/server/rooms/outcomes";
import { OutcomePanel } from "./outcome-panel";
import { RoomSettings } from "./room-settings";
import { RoundPreapprovals } from "./round-preapprovals";
import { SessionGrants } from "@/components/chat/session-grants";
import type {
  RoomReadPreapprovalView,
  RoundReadPreapprovals,
} from "@/lib/server/rooms/preapproval";
import { RunPanel } from "./run-panel";
import { UptakeLabel } from "./uptake-label";
import { hideHeaders } from "@/lib/chat/uptake-header";
import { SchedulesPanel } from "@/components/schedules-panel";
import type { RoomRunDTO } from "@/lib/server/rooms/runs/service";
import {
  firstOfRunRounds,
  runRoundOf,
} from "@/lib/server/rooms/runs/round-labels";

/**
 * A room (002 US1, US2; FR-005–FR-013): the history, the running round's speakers, and
 * the composer. Each speaker's turn is its own stream (`useRoomTurn`); the client starts
 * a turn only when it is ready, mirroring the order the server enforces (in turn and
 * discuss: one after another; independent: together, after a facilitator's opening).
 * Every tool call shows its own card, decided per member.
 */
export type RoomViewData = {
  id: string;
  name: string;
  roundStyle: "independent" | "in_turn";
  facilitatorPersonaId: string | null;
  members: { personaId: string; name: string }[];
  activeRound: ActiveRound | null;
  /** 021 FR-018. */
  discussSuggested: boolean;
  uptake: boolean;
  uptakeSwitch: RoomDetail["uptakeSwitch"];
  uptakeStates: RoomDetail["uptakeStates"];
  history: PersonaUIMessage[];
  /** Message id → author persona id (null for the owner). */
  authors: Record<string, string | null>;
  outcomes: {
    revisions: OutcomeRevisionDTO[];
    draft: OutcomeDraftDTO | null;
  };
  /** 003: the room's latest run, if any. */
  run: RoomRunDTO | null;
  /** 003 US5: the room's runs, newest first, and which rounds belong to a run. */
  runs: RoomRunDTO[];
  runRounds: Record<string, { runId: string; position: number }>;
  /** 022: "Tool permissions in this room"; null when it can't be read. */
  toolPermissions?: RoomReadPreapprovalView | null;
  /** 022 FR-011: each round's calls that ran without a card. */
  preapprovedByRound?: Record<string, RoundReadPreapprovals>;
  /** 022: the calls the server recorded as decided by the room (#104 review). */
  roomDecidedCallIds?: string[];
};

type ActiveRound = {
  id: string;
  style: "independent" | "in_turn";
  kind: "message" | "discuss";
  speakers: Slot[];
  /** 021: the round's own setting. */
  uptake: boolean;
  startedAt: string;
};

/** How often an idle room looks for a round started elsewhere. */
const IDLE_POLL_MS = 15_000;

const TURN_LABEL = { open: "opens", reply: "", close: "closes" } as const;

export function RoomView({ room }: { room: RoomViewData }) {
  const id = useId();
  const router = useRouter();
  const { data } = useStudio();
  const [round, setRound] = useState<ActiveRound | null>(room.activeRound);
  const [text, setText] = useState("");
  const [addressed, setAddressed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [citation, setCitation] = useState<{
    c: CitationPartData;
    author: string;
  } | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<RoomPanelTab>("settings");
  const [contextId, setContextId] = useState<string | null>(null);
  const panelOpener = useRef<HTMLButtonElement>(null);
  const contextOpener = useRef<HTMLElement | null>(null);
  const closePanel = useCallback(() => {
    setPanelOpen(false);
    panelOpener.current?.focus();
  }, []);
  const closeContext = useCallback(() => {
    setContextId(null);
    contextOpener.current?.focus();
    contextOpener.current = null;
  }, []);
  const openContext = (personaId: string, from: HTMLElement | null) => {
    contextOpener.current = from;
    setPanelOpen(false);
    setContextId(personaId);
  };
  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash;
      if (hash.startsWith("#outcome")) {
        setPanelTab("outcome");
        setPanelOpen(true);
      } else if (hash.startsWith("#run-")) {
        setPanelTab("run");
        setPanelOpen(true);
      }
    };
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);
  const [states, setStates] = useState<Record<number, string>>({});
  const [finishing, setFinishing] = useState<{
    roundId: string;
    room: RoomViewData;
    polls: number;
  } | null>(null);
  // 003 US2: decisions on a paused run's cards, sent once every card in the reply is answered.
  const [runDecisions, setRunDecisions] = useState<
    Record<string, ToolDecision>
  >({});
  // A refresh brings the server's view of the running round (e.g. after a reload, or
  // when a turn failed and the round is still open): follow it when it changes.
  const serverRoundId = room.activeRound?.id ?? null;
  const [seenRoundId, setSeenRoundId] = useState(serverRoundId);
  if (seenRoundId !== serverRoundId) {
    setSeenRoundId(serverRoundId);
    // A round this page started is the same one; its turns' states stay.
    if (round?.id !== serverRoundId) {
      setStates({});
      setFinishing(null);
    }
    setRound(room.activeRound);
  }

  const personaOf = useCallback(
    (personaId: string | null | undefined): Persona => {
      const live = personaId ? data.personas[personaId]?.persona : undefined;
      if (live) return live;
      const name =
        room.members.find((m) => m.personaId === personaId)?.name ??
        "A persona no longer in this room";
      const any = Object.values(data.personas)[0]?.persona;
      return {
        ...(any as Persona),
        id: personaId ?? "deleted",
        name,
        identity: "",
      };
    },
    [data.personas, room.members],
  );

  // Saved messages of the running round are shown in its speaker slots instead.
  const history = room.history.filter(
    (m) => !round || m.metadata?.roomRoundId !== round.id || m.role === "user",
  );
  // 022: a round's calls without a card are listed once, after its last message.
  const lastOfRound = new Map<string, number>();
  history.forEach((m, i) => {
    const id = m.metadata?.roomRoundId;
    if (id) lastOfRound.set(id, i);
  });
  const roomDecided = new Set(room.roomDecidedCallIds ?? []);
  // 003 US5 (#203): each run round is labelled once, at its first message.
  const runLabelAt = firstOfRunRounds(
    history.map((m) => m.metadata?.roomRoundId),
    (id) => id in room.runRounds,
  );
  const initialFor = (slot: Slot) =>
    round
      ? room.history.find(
          (m) =>
            m.role === "assistant" &&
            m.metadata?.roomRoundId === round.id &&
            m.metadata?.roomTurn === slot.turn &&
            room.authors[m.id] === slot.personaId,
        )
      : undefined;

  const finished = round
    ? round.speakers.map(
        (_, k) => states[k] === "finished" || states[k] === "failed",
      )
    : [];
  const sequential =
    !!round && (round.kind === "discuss" || round.style === "in_turn");
  const done = !!round && finished.length > 0 && finished.every(Boolean);
  // #15: every turn has ended here, but the server closes the round a moment later. The
  // room stays locked ("Finishing the round…", Stop available) until fresh page data
  // shows the round closed; `room` is new on every refresh, so it marks fresh data.
  if (done && round && finishing?.roundId !== round.id)
    setFinishing({ roundId: round.id, room, polls: 0 });
  const step = finishing
    ? finishingStep({
        finishingRoundId: finishing.roundId,
        serverRoundId,
        fresh: room !== finishing.room,
        elapsedMs: finishing.polls * FINISH_POLL_MS,
      })
    : null;
  if (step === "release") {
    // The server's round is now none, or another one (started elsewhere): follow it.
    setRound(room.activeRound);
    setStates({});
    setFinishing(null);
  }
  const stuck = step === "stuck";
  useEffect(() => {
    if (!finishing) return;
    const t = setTimeout(
      () => {
        setFinishing((f) => f && { ...f, room, polls: f.polls + 1 });
        router.refresh();
      },
      finishing.polls === 0 ? 0 : FINISH_POLL_MS,
    );
    return () => clearTimeout(t);
  }, [finishing, room, router]);

  // #77: while a round is open, ask the server again, so what happens in another tab or
  // on the server shows here. Finishing asks more often, and a run's panel asks for a run.
  const asking = !!round && !finishing;
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAt = round?.startedAt;
  useEffect(() => {
    if (!startedAt) return;
    const tick = () => setElapsedMs(Date.now() - Date.parse(startedAt));
    tick();
    const t = setInterval(tick, ROUND_POLL_MS);
    return () => clearInterval(t);
  }, [startedAt]);
  useEffect(() => {
    // Also with no round: one may be started in another tab. Slowly, and only when seen.
    const ask = () => {
      if (!document.hidden) router.refresh();
    };
    const t = setInterval(ask, asking ? ROUND_POLL_MS : IDLE_POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [asking, router]);
  const progress = round
    ? roundText({
        elapsedMs,
        slots: round.speakers.map((s, k) => ({
          name: personaOf(s.personaId).name,
          state: (states[k] ?? "waiting") as SlotSummary["state"],
        })),
      })
    : null;

  async function post(path: string, body: unknown) {
    const res = await fetch(`/api/rooms/${room.id}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string };
    } & Partial<ActiveRound & { roundId: string }>;
    return { ok: res.ok, json };
  }

  async function startRound(kind: "message" | "discuss") {
    setBusy(true);
    setError(null);
    try {
      const body =
        kind === "message"
          ? {
              kind,
              message: { id: `u-${crypto.randomUUID()}`, text: text.trim() },
              ...(addressed.length ? { addressed } : {}),
            }
          : { kind };
      const r = await post("/rounds", body);
      if (!r.ok) {
        // The server still holds a round the page doesn't show: pick it up (#15).
        if (r.json.error?.code === "round_running") router.refresh();
        return setError(r.json.error?.message ?? "Couldn't start.");
      }
      setStates({});
      setFinishing(null);
      setRound({
        id: r.json.roundId!,
        style: r.json.style!,
        kind,
        speakers: r.json.speakers!,
        uptake: !!r.json.uptake,
        startedAt: new Date().toISOString(),
      });
      setText("");
      setAddressed([]);
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!round) return;
    setBusy(true);
    const r = await post(`/rounds/${round.id}/stop`, {});
    setBusy(false);
    if (!r.ok) return setError(r.json.error?.message ?? "Couldn't stop.");
    setRound(null);
    setStates({});
    setFinishing(null);
    router.refresh();
  }

  const hasReplies = room.history.some((m) => m.role === "assistant");
  // 003: while a run is going, the room is its; the owner's composer waits.
  const running = !!room.run && room.run.status !== "ended";
  const locked = !!round || running;
  const paused = room.run?.status === "awaiting_approval" ? room.run : null;
  // 003 US3: during a run the owner can still write; the message joins the members'
  // next turns, and typing holds new turns (a ping at most every 3 s).
  const lastPing = useRef(0);
  function typing() {
    if (!running || !room.run) return;
    const now = Date.now();
    if (now - lastPing.current < 3000) return;
    lastPing.current = now;
    void roomRunTyping({ roomId: room.id, runId: room.run.id }).catch(() => {});
  }
  async function sendToRun() {
    setBusy(true);
    setError(null);
    try {
      const r = await post("/rounds", {
        kind: "message",
        message: { id: `u-${crypto.randomUUID()}`, text: text.trim() },
      });
      if (!r.ok) return setError(r.json.error?.message ?? "Couldn't send.");
      setText("");
      lastPing.current = 0;
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function decideRunCard(
    pending: { id: string; approvalId?: string; grantOffer?: number }[],
    viewId: string,
    decision: ToolDecision,
  ) {
    if (!paused) return;
    const card = pending.find((c) => c.id === viewId);
    if (!card?.approvalId) return;
    // 027: the third choice only where the card offers it.
    const next = {
      ...runDecisions,
      [card.approvalId]:
        decision === "approve-session" && !card.grantOffer
          ? "approve"
          : decision,
    };
    setRunDecisions(next);
    if (pending.some((c) => !c.approvalId || !(c.approvalId in next))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await decideRoomRunApproval({
        runId: paused.id,
        approvals: pending.map((c) => ({
          approvalId: c.approvalId!,
          approved: next[c.approvalId!] !== "decline",
          ...(next[c.approvalId!] === "approve-session" ? { grant: true } : {}),
        })),
      });
      if (!r.ok) setError(r.error.message);
      setRunDecisions({});
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  // A reply of this round isn't in the page's data yet, so its speaker's slot names it.
  const [liveAuthors, setLiveAuthors] = useState<Record<string, string>>({});
  // Stable, so a slot's effects run only when what they report changes. New functions on
  // every render set state again after each one, and while a refresh was pending React
  // couldn't skip that: the page rendered without end and the refresh never came (#77).
  const onReply = useCallback(
    (messageId: string, personaId: string) =>
      setLiveAuthors((all) =>
        all[messageId] ? all : { ...all, [messageId]: personaId },
      ),
    [],
  );
  const onState = useCallback(
    (k: number, s: string) =>
      setStates((all) => (all[k] === s ? all : { ...all, [k]: s })),
    [],
  );
  const authorNameOf = (messageId: string): string | null => {
    const author = liveAuthors[messageId] ?? room.authors[messageId];
    return author ? personaOf(author).name : null;
  };
  const view = (m: PersonaUIMessage) =>
    toViewMessage(m, new Date(0).toISOString(), room.id);

  const contextData = contextId ? data.personas[contextId] : undefined;
  const permissionState = room.toolPermissions?.available
    ? roomSwitchWord(room.toolPermissions)
    : null;

  return (
    <main className="chat-layout room-page" aria-labelledby={`${id}-title`}>
      <div className="chat-main">
        <header className="chat-header room-header">
          <span className="room-symbol">
            <Users size={20} aria-hidden />
          </span>
          <div className="room-header-copy">
            <h1 id={`${id}-title`}>{room.name}</h1>
            <ul className="room-member-strip" aria-label="Room members">
              {room.members.map((m) => {
                const persona = personaOf(m.personaId);
                const facilitator = room.facilitatorPersonaId === m.personaId;
                return (
                  <li key={m.personaId}>
                    {persona.avatar ? (
                      <Portrait persona={persona} size={28} decorative />
                    ) : null}
                    <span>
                      {m.name}
                      {facilitator ? " · Facilitator" : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
            {permissionState && (
              <p className="room-permission-state">
                Tool permissions: {permissionState}
              </p>
            )}
          </div>
          <Button
            ref={panelOpener}
            type="button"
            variant="outline"
            aria-expanded={panelOpen}
            aria-controls={panelOpen ? undefined : undefined}
            onClick={() => {
              setContextId(null);
              setPanelOpen((open) => !open);
            }}
          >
            <PanelRight aria-hidden /> Room panels
          </Button>
        </header>

        <SessionGrants
          where={{ roomId: room.id }}
          refreshKey={`${round?.id ?? ""}:${history.length}:${busy}:${JSON.stringify(states)}`}
        />

        <section
          aria-label="Room conversation"
          className="transcript room-transcript"
        >
          {history.length === 0 && !round && (
            <p>
              Ask the room something. Each persona answers from its own
              knowledge.
            </p>
          )}
          {history.map((m, i) => {
            const author = room.authors[m.id] ?? null;
            // 003 US5: the first message of a run's round is labelled, with an anchor.
            const roundId = m.metadata?.roomRoundId;
            const runRound = roundId ? room.runRounds[roundId] : undefined;
            const firstOfRound = runLabelAt.has(i);
            const runOf = runRound
              ? room.runs.find((r) => r.id === runRound.runId)
              : undefined;
            const persona = personaOf(author ?? room.members[0]?.personaId);
            const turn = m.metadata?.roomTurn;
            const calls = toolCallsFromMessages([m], {
              conversationId: room.id,
              personaId: persona.id,
              roomDecided,
            });
            const preapproved =
              roundId && lastOfRound.get(roundId) === i
                ? room.preapprovedByRound?.[roundId]
                : undefined;
            if (m.metadata?.notAnswered)
              return (
                <p key={m.id} id={`reply-${m.id}`} className="room-turn-label">
                  {persona.name} didn’t answer before the round ended.
                </p>
              );
            return (
              <div key={m.id} id={`reply-${m.id}`} className="room-message">
                {firstOfRound && runRound && (
                  <p
                    className="room-turn-label"
                    id={`run-${runRound.runId}-round-${runRound.position}`}
                  >
                    {runRound.position === 1 && (
                      <span id={`run-${runRound.runId}`} />
                    )}
                    Room run{runOf ? `: ${runOf.goal}` : ""} · round{" "}
                    {runRoundOf(runRound.position, runOf?.limits.rounds)}
                  </p>
                )}
                {(turn === "open" || turn === "close") && (
                  <p className="room-turn-label">
                    {persona.name} {TURN_LABEL[turn]} the round as facilitator
                  </p>
                )}
                <MessageItem
                  note={
                    m.role === "assistant" &&
                    m.metadata && (
                      <UptakeLabel
                        metadata={m.metadata}
                        authorOf={authorNameOf}
                        state={room.uptakeStates[m.id]}
                      />
                    )
                  }
                  message={view(m)}
                  persona={persona}
                  streaming={false}
                  toolCalls={calls}
                  onDecide={(viewId, decision) => {
                    const pending = calls.filter((c) => c.status === "pending");
                    void decideRunCard(pending, viewId, decision);
                  }}
                  onCitation={(c) => setCitation({ c, author: persona.name })}
                  onContext={() =>
                    openContext(
                      persona.id,
                      document.activeElement instanceof HTMLElement
                        ? document.activeElement
                        : null,
                    )
                  }
                  canSaveToArtifacts={m.role === "assistant"}
                  groundingInDetails
                />
                {preapproved && <RoundPreapprovals round={preapproved} />}
              </div>
            );
          })}
          {round && (
            <div role="group" aria-label="This round">
              {round.speakers.map((slot, k) => (
                <TurnSlot
                  key={`${round.id}-${k}`}
                  roomId={room.id}
                  roundId={round.id}
                  index={k}
                  slot={slot}
                  persona={personaOf(slot.personaId)}
                  initial={initialFor(slot)}
                  refreshed={room}
                  uptake={round.uptake}
                  authorOf={authorNameOf}
                  onReply={onReply}
                  ready={slotReady({
                    sequential,
                    slots: round.speakers,
                    k,
                    finished,
                  })}
                  onState={onState}
                  onCitation={(c, author) => setCitation({ c, author })}
                  onContext={(from) => openContext(slot.personaId, from)}
                />
              ))}
            </div>
          )}
        </section>

        <form
          className="composer composer-wrap room-composer"
          aria-label="Message the room"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim())
              void (running && !round ? sendToRun() : startRound("message"));
          }}
        >
          <fieldset>
            <legend>Ask the room</legend>
            <div className="flex flex-wrap gap-2">
              {room.members.map((m) => {
                const on = addressed.includes(m.personaId);
                return (
                  <Button
                    key={m.personaId}
                    type="button"
                    size="sm"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    disabled={locked}
                    onClick={() =>
                      setAddressed((a) =>
                        on
                          ? a.filter((x) => x !== m.personaId)
                          : [...a, m.personaId],
                      )
                    }
                  >
                    @{m.name}
                  </Button>
                );
              })}
            </div>
          </fieldset>
          <label htmlFor={`${id}-text`} className="sr-only">
            Message
          </label>
          <Textarea
            id={`${id}-text`}
            value={text}
            maxLength={8000}
            disabled={!!round || busy}
            placeholder={
              running
                ? "Add something for the run to consider…"
                : "Ask the room…"
            }
            onChange={(e) => {
              setText(e.target.value);
              typing();
            }}
          />
          {error && <p role="alert">{error}</p>}
          {/* 015 US5 (#194, R19) and #170: one help line for Send and Discuss. */}
          <p
            id={`${id}-actions-help`}
            className="room-composer-help"
            role={room.discussSuggested && !locked ? "status" : undefined}
          >
            {running
              ? "Send adds your message for the run to consider."
              : room.discussSuggested && !locked
                ? "Members answered separately. Discuss has them respond to each other's replies."
                : "Send asks the selected personas, or everyone if none are selected. Discuss has them respond to each other."}
          </p>
          <div className="room-composer-actions">
            <Button
              type="submit"
              disabled={!!round || busy || !text.trim()}
              aria-describedby={`${id}-actions-help`}
            >
              Send
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={locked || busy || !hasReplies}
              aria-describedby={`${id}-actions-help`}
              onClick={() => void startRound("discuss")}
            >
              <MessageSquare aria-hidden /> Discuss
            </Button>
            {round && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void stop()}
              >
                <Square aria-hidden /> Stop
              </Button>
            )}
          </div>
          <p
            role="status"
            className={
              finishing || progress?.waiting
                ? "text-sm text-muted-foreground"
                : "sr-only"
            }
          >
            {stuck
              ? "This round hasn't closed yet. It closes by itself after about 6 minutes, or stop it to carry on."
              : finishing
                ? "Finishing the round…"
                : round
                  ? `A round is running. ${progress?.waiting ?? ""}`.trim()
                  : ""}
          </p>
          {progress && !finishing && (
            <p className="text-sm text-muted-foreground">{progress.clock}</p>
          )}
        </form>
      </div>

      <RoomSidePanel
        open={panelOpen}
        tab={panelTab}
        onTab={setPanelTab}
        onClose={closePanel}
      >
        {{
          run: (
            <RunPanel
              roomId={room.id}
              run={room.run}
              runs={room.runs}
              outcomeIds={[
                ...(room.outcomes.draft ? [room.outcomes.draft.outcomeId] : []),
                ...room.outcomes.revisions.map((r) => r.outcomeId),
              ]}
              canStart={!locked && room.members.length >= 2}
            />
          ),
          settings: (
            <RoomSettings
              roomId={room.id}
              name={room.name}
              memberIds={room.members.map((m) => m.personaId)}
              members={room.members}
              uptake={room.uptake}
              uptakeSwitch={room.uptakeSwitch}
              locked={locked}
              toolPermissions={room.toolPermissions}
              roundStyle={room.roundStyle}
              facilitatorPersonaId={room.facilitatorPersonaId}
            />
          ),
          schedules: (
            <section aria-label="Room schedules">
              <SchedulesPanel roomId={room.id} />
            </section>
          ),
          outcome: (
            <OutcomePanel
              roomId={room.id}
              members={room.members}
              facilitatorPersonaId={room.facilitatorPersonaId}
              canDraft={!locked && hasReplies}
              draft={room.outcomes.draft}
              revisions={room.outcomes.revisions}
            />
          ),
        }}
      </RoomSidePanel>

      {contextData && (
        <PersonaContextPanel
          data={contextData}
          citation={null}
          onClose={closeContext}
          onCitation={() => {}}
          onBack={closeContext}
          onEdit={() => {
            router.push(`/personas/${contextData.persona.id}/edit?tab=soul`);
          }}
        />
      )}

      <Dialog open={!!citation} onOpenChange={(o) => !o && setCitation(null)}>
        <DialogContent>
          <DialogTitle>
            {citation?.c.sourceTitle}
            {citation?.c.location ? ` · ${citation.c.location}` : ""}
          </DialogTitle>
          <DialogDescription>
            Cited by {citation?.author} from its own{" "}
            {citation?.c.kind === "tool_result" ? "tool result" : "knowledge"}.
          </DialogDescription>
          <blockquote>{citation?.c.passage}</blockquote>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Close
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function TurnSlot({
  roomId,
  roundId,
  index,
  slot,
  persona,
  initial,
  refreshed,
  uptake,
  authorOf,
  onReply,
  ready,
  onState,
  onCitation,
  onContext,
}: {
  roomId: string;
  roundId: string;
  index: number;
  slot: Slot;
  persona: Persona;
  initial?: PersonaUIMessage;
  refreshed: unknown;
  uptake: boolean;
  authorOf: (messageId: string) => string | null;
  onReply: (messageId: string, personaId: string) => void;
  ready: boolean;
  onState: (index: number, state: string) => void;
  onCitation: (c: CitationPartData, author: string) => void;
  onContext: (from: HTMLElement | null) => void;
}) {
  const t = useRoomTurn({
    roomId,
    roundId,
    index,
    personaId: slot.personaId,
    turn: slot.turn,
    initial,
    refreshed,
  });
  const { start, started, state } = t;
  useEffect(() => {
    if (ready && !started) start();
  }, [ready, started, start]);
  useEffect(() => {
    onState(index, state);
  }, [index, state, onState]);

  const replyId = t.reply?.id;
  useEffect(() => {
    if (replyId) onReply(replyId, slot.personaId);
  }, [replyId, slot.personaId, onReply]);

  const label = `${persona.name}${TURN_LABEL[slot.turn] ? ` ${TURN_LABEL[slot.turn]} the round` : ""}`;
  if (t.reply?.metadata?.notAnswered)
    return (
      <p className="room-slot" aria-label={label}>
        {persona.name} didn’t answer.
      </p>
    );
  if (!t.reply)
    return (
      <p className="room-slot" aria-label={label}>
        {persona.name}{" "}
        {state === "elsewhere"
          ? "is answering in another page, or was cut off."
          : state === "failed"
            ? `couldn't answer: ${t.error}`
            : state === "running"
              ? "is answering…"
              : "is waiting for its turn."}
      </p>
    );
  const shown = uptake
    ? { ...t.reply, parts: hideHeaders(t.reply.parts, state === "running") }
    : t.reply;
  const message = toViewMessage(shown, new Date().toISOString(), roomId);
  const toolCalls = toolCallsFromMessages([t.reply], {
    conversationId: roomId,
    personaId: persona.id,
    streaming: state === "running",
  });
  return (
    <div id={`reply-${t.reply.id}`} className="room-slot" aria-label={label}>
      <MessageItem
        note={
          state !== "running" &&
          t.reply.metadata && (
            <UptakeLabel metadata={t.reply.metadata} authorOf={authorOf} />
          )
        }
        message={message}
        persona={persona}
        streaming={state === "running"}
        toolCalls={toolCalls}
        onDecide={(toolCallId, decision) => {
          const call = toolCalls.find((c) => c.id === toolCallId);
          if (!call?.approvalId || call.status !== "pending") return;
          t.decide(
            call.approvalId,
            decision !== "decline",
            decision === "approve-session" && !!call.grantOffer,
          );
        }}
        onCitation={(c) => onCitation(c, persona.name)}
        onContext={() =>
          onContext(
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null,
          )
        }
        canSaveToArtifacts
        groundingInDetails
      />
      {t.error && <p role="alert">{t.error}</p>}
    </div>
  );
}

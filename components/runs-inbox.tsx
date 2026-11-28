"use client";
import { formatDateTime } from "@/lib/format";
import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { listRuns, listSchedules } from "@/lib/server/actions/schedules";
import {
  decideRoomRunApproval,
  listAwaitingRoomRuns,
} from "@/lib/server/actions/room-runs";
import type { AwaitingRoomRunDTO } from "@/lib/server/rooms/runs/decide";
import { Button } from "@/components/ui/button";
import type { RunDTO, ScheduleDTO } from "@/lib/server/schedules/service";
import { reasonSentence, STATUS_LABEL } from "@/lib/schedules/reasons";
import { useStudio } from "./studio-provider";

/**
 * The Runs inbox (012 US4; contracts/runs-inbox.md; T054): runs that need the owner (an
 * approval with a deadline), problems (failed runs and paused schedules), and history.
 * Every status is text with a fixed reason sentence, never colour alone.
 */
type Group = "all" | "needs_you" | "problems" | "history";

export function RunsInbox() {
  const id = useId();
  const personas = useStudio().data.personas;
  const live = useMemo(
    () => Object.values(personas).filter((p) => p.live),
    [personas],
  );
  const [runs, setRuns] = useState<RunDTO[]>([]);
  const [paused, setPaused] = useState<ScheduleDTO[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [persona, setPersona] = useState("all");
  const [group, setGroup] = useState<Group>("all");
  // 003 US2: room runs paused on a member's tool card.
  const [roomRuns, setRoomRuns] = useState<AwaitingRoomRunDTO[]>([]);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    void Promise.all([
      listRuns({ filter: "all" }),
      Promise.all(live.map((p) => listSchedules({ personaId: p.persona.id }))),
      listAwaitingRoomRuns(),
    ]).then(([r, lists, waiting]) => {
      if (!current) return;
      if (waiting.ok) setRoomRuns(waiting.data);
      if (r.ok) setRuns(r.data);
      else setError(r.error.message);
      setPaused(
        lists.flatMap((l) =>
          l.ok ? l.data.filter((s) => s.pausedReason === "failures") : [],
        ),
      );
      setLoaded(true);
    });
    return () => {
      current = false;
    };
  }, [live, reload]);

  async function decide(r: AwaitingRoomRunDTO, approved: boolean) {
    setDeciding(r.runId);
    setError(null);
    try {
      const res = await decideRoomRunApproval({
        runId: r.runId,
        approvals: r.cards.map((c) => ({ approvalId: c.approvalId, approved })),
      });
      if (!res.ok) setError(res.error.message);
      setReload((n) => n + 1);
    } finally {
      setDeciding(null);
    }
  }
  const roomRunsShown = roomRuns.filter(
    (r) => persona === "all" || r.personaId === persona,
  );
  const roomRow = (r: AwaitingRoomRunDTO) => (
    <li key={r.runId}>
      <b>{r.personaId ? name(r.personaId) : "A member"}</b> in {r.roomName} ·
      Room run · Waiting for your approval
      {r.approvalDeadline && (
        <>
          {" "}
          until{" "}
          <time dateTime={r.approvalDeadline}>
            {formatDateTime(r.approvalDeadline)}
          </time>
        </>
      )}
      <p>Goal: {r.goal}</p>
      {r.cards.map((c) => (
        <p key={c.approvalId}>
          Wants to use <b>{c.toolName.split("__").at(-1)}</b> with{" "}
          <code>{JSON.stringify(c.input)}</code>
        </p>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={deciding === r.runId}
          onClick={() => void decide(r, true)}
        >
          Approve
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={deciding === r.runId}
          onClick={() => void decide(r, false)}
        >
          Decline
        </Button>
        <Link href={`/rooms/${r.roomId}`}>Open room</Link>
      </div>
    </li>
  );

  const name = (personaId: string) =>
    personas[personaId]?.persona.name ?? "A persona";
  const shown = runs.filter(
    (r) => persona === "all" || r.personaId === persona,
  );
  const needsYou = shown
    .filter((r) => r.status === "awaiting_approval")
    .sort((a, b) =>
      (a.approvalDeadline ?? "").localeCompare(b.approvalDeadline ?? ""),
    );
  const problems = shown.filter((r) => r.status === "failed");
  const pausedShown = paused.filter(
    (s) => persona === "all" || s.personaId === persona,
  );
  const history = shown.filter(
    (r) => r.status !== "awaiting_approval" && r.status !== "failed",
  );

  const row = (r: RunDTO) => {
    const reason = reasonSentence(r.reason, r.reasonDetail);
    return (
      <li key={r.id}>
        <b>{r.personaId ? name(r.personaId) : "Room"}</b> · {r.scheduleName} ·
        Run {r.runNumber} · {STATUS_LABEL[r.status]}
        {reason && <> · {reason}</>} ·{" "}
        <time dateTime={r.scheduledFor}>{formatDateTime(r.scheduledFor)}</time>
        {r.status === "awaiting_approval" && r.approvalDeadline && (
          <>
            {" "}
            · Waiting for your approval until{" "}
            <time dateTime={r.approvalDeadline}>
              {formatDateTime(r.approvalDeadline)}
            </time>
          </>
        )}
        {r.summary && <p>{r.summary}</p>}
        {r.conversationId && (
          <>
            {" "}
            <Link href={`/personas/${r.personaId}/chat/${r.conversationId}`}>
              Open conversation
            </Link>
          </>
        )}
        {r.roomId && (
          <>
            {" "}
            <Link href={`/rooms/${r.roomId}`}>Open room</Link>
          </>
        )}
      </li>
    );
  };

  return (
    <div className="editor-surface">
      <Inbox size={28} aria-hidden />
      <h1>Runs</h1>
      <p>
        What your scheduled personas did, what&apos;s waiting for you, and what
        went wrong.
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-4" role="group" aria-label="Filters">
        {/* 015 US5 (R16): a flex item grows to its select's longest option (a long
            persona name); cap it at the row's width. */}
        <label htmlFor={`${id}-persona`} className="max-w-full min-w-0">
          Persona{" "}
          <select
            id={`${id}-persona`}
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
          >
            <option value="all">All personas</option>
            {live.map((p) => (
              <option key={p.persona.id} value={p.persona.id}>
                {p.persona.name}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`${id}-group`}>
          Show{" "}
          <select
            id={`${id}-group`}
            value={group}
            onChange={(e) => setGroup(e.target.value as Group)}
          >
            <option value="all">Everything</option>
            <option value="needs_you">Needs you</option>
            <option value="problems">Problems</option>
            <option value="history">History</option>
          </select>
        </label>
      </div>

      {loaded &&
      runs.length === 0 &&
      paused.length === 0 &&
      roomRuns.length === 0 ? (
        <p>No runs yet. Put a persona on a schedule from its Schedules tab.</p>
      ) : (
        <>
          {(group === "all" || group === "needs_you") && (
            <section aria-label="Needs you">
              <h2>Needs you</h2>
              {needsYou.length || roomRunsShown.length ? (
                <ul>
                  {roomRunsShown.map(roomRow)}
                  {needsYou.map(row)}
                </ul>
              ) : (
                <p>Nothing is waiting for you.</p>
              )}
            </section>
          )}
          {(group === "all" || group === "problems") && (
            <section aria-label="Problems">
              <h2>Problems</h2>
              {problems.length || pausedShown.length ? (
                <ul>
                  {pausedShown.map((s) => (
                    <li key={s.id}>
                      <b>{name(s.personaId ?? "")}</b> · {s.name} · Paused after
                      3 failed runs.{" "}
                      <Link
                        href={`/personas/${s.personaId}/edit?tab=schedules`}
                      >
                        Open schedules
                      </Link>
                    </li>
                  ))}
                  {problems.map(row)}
                </ul>
              ) : (
                <p>No problems.</p>
              )}
            </section>
          )}
          {(group === "all" || group === "history") && (
            <section aria-label="History">
              <h2>History</h2>
              {history.length ? (
                <ul>{history.map(row)}</ul>
              ) : (
                <p>No finished runs yet.</p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

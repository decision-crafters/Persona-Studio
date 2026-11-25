"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  listRoomRuns,
  startRoomRun,
  stopRoomRun,
} from "@/lib/server/actions/room-runs";
import {
  DEFAULT_RUN_LIMITS,
  RUN_LIMIT_BOUNDS,
  type RunLimits,
} from "@/lib/server/rooms/runs/limits";
import type { RoomRunDTO } from "@/lib/server/rooms/runs/service";

/**
 * A room's run (003 US1, T016): give the room a goal and let it work without you. While a
 * run is going the panel shows its round, tokens and time against its limits, with Stop,
 * and refreshes the room every 5 s (research R9 as amended: polling). Ended runs say why.
 */
const POLL_MS = 5000;

const END_TEXT: Record<NonNullable<RoomRunDTO["endReason"]>, string> = {
  goal_met: "the facilitator reported the goal met",
  round_limit: "it reached its round limit",
  time_limit: "it reached its time limit",
  token_limit: "it reached its token limit",
  stopped: "you stopped it",
  expired: "an approval wasn't given in time",
  failed: "every turn in a round failed",
  too_few_members: "the room had fewer than two members",
  rooms_off: "Rooms was turned off",
};

const LIMIT_LABEL: Record<keyof RunLimits, string> = {
  rounds: "Rounds",
  minutes: "Minutes",
  tokens: "Tokens",
};

export function RunPanel({
  roomId,
  run,
  runs = [],
  outcomeIds = [],
  canStart,
}: {
  roomId: string;
  /** The room's latest run, if any. */
  run: RoomRunDTO | null;
  /** 003 US5: the room's runs, newest first (the first page). */
  runs?: RoomRunDTO[];
  /** Outcome drafts and revisions on the page, so a run can link to its own. */
  outcomeIds?: string[];
  /** No round is going and the room has at least two members. */
  canStart: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const active = !!run && run.status !== "ended";
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState("");
  const [limits, setLimits] = useState<RunLimits>(DEFAULT_RUN_LIMITS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [older, setOlder] = useState<RoomRunDTO[]>([]);
  const [noMore, setNoMore] = useState(runs.length < 20);
  // #205: Start and Stop replace the button that had focus, so focus moves to the panel's
  // heading instead of falling to the page (WCAG 2.4.3).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);
  const past = [...runs, ...older].filter((r) => r.status === "ended");

  async function showOlder() {
    const last = [...runs, ...older].at(-1);
    if (!last) return;
    setBusy(true);
    try {
      const r = await listRoomRuns({ roomId, before: last.createdAt });
      if (!r.ok) return setError(r.error.message);
      setOlder((o) => [...o, ...r.data.runs]);
      if (r.data.runs.length < 20) setNoMore(true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [active, router]);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const r = await startRoomRun({ roomId, goal: goal.trim(), limits });
      if (!r.ok) return setError(r.error.message);
      started.current = true;
      setOpen(false);
      setGoal("");
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!run) return;
    // Stop is disabled while it works and removed once the run ends.
    headingRef.current?.focus();
    setBusy(true);
    setError(null);
    try {
      const r = await stopRoomRun({ runId: run.id });
      if (!r.ok) setError(r.error.message);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="editor-surface" aria-labelledby={`${id}-title`}>
      <h2
        id={`${id}-title`}
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-foreground"
      >
        Room run
      </h2>
      {active && run ? (
        <>
          <p className="text-sm text-foreground">
            <b>
              {run.status === "queued"
                ? "Starting"
                : run.status === "awaiting_approval"
                  ? "Waiting for you"
                  : "Working"}
            </b>{" "}
            on: {run.goal}
          </p>
          {run.status === "awaiting_approval" && (
            <p className="text-sm text-foreground">
              A member asked to use a tool. Nothing else runs until you approve
              or decline its card in the conversation
              {run.approvalDeadline && (
                <>
                  , by{" "}
                  <time dateTime={run.approvalDeadline}>
                    {new Date(run.approvalDeadline).toLocaleString(undefined, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                  . After that the run ends and the tool isn&apos;t used
                </>
              )}
              .
            </p>
          )}
          <p
            className="text-sm text-foreground"
            role="status"
            aria-live="polite"
          >
            Round {Math.min(run.roundsDone + 1, run.limits.rounds)} of{" "}
            {run.limits.rounds} · {run.tokensUsed.toLocaleString("en")} of{" "}
            {run.limits.tokens.toLocaleString("en")} tokens ·{" "}
            {run.activeMinutes} of {run.limits.minutes} minutes
          </p>
          <p className="text-sm text-foreground">
            The members take turns on their own; you can leave and come back.
            Anything you write in the room joins their next turns.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={busy || run.stopRequested}
            onClick={() => void stop()}
          >
            <Square aria-hidden /> {run.stopRequested ? "Stopping…" : "Stop"}
          </Button>
        </>
      ) : (
        <>
          {run?.endReason && (
            <p className="text-sm text-foreground">
              The last run ({run.goal}) ended after {run.roundsDone}{" "}
              {run.roundsDone === 1 ? "round" : "rounds"}:{" "}
              {END_TEXT[run.endReason]}.
              {run.outcomeId ? " Its outcome draft is below." : ""}
              {!run.outcomeId && run.outcomeDraftFailed
                ? " Its outcome draft failed: use Draft outcome to try again."
                : ""}
            </p>
          )}
          <p className="text-sm text-foreground">
            Give the room a goal, and its members work on it round after round
            without you, until a limit is reached. Then the room drafts an
            outcome for you to accept, edit or discard.
          </p>
          <Button
            type="button"
            disabled={!canStart || busy}
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            <Play aria-hidden /> Start a run
          </Button>
        </>
      )}
      {error && !open && <p role="alert">{error}</p>}

      {past.length > 0 && (
        <>
          <h3 className="text-base font-semibold text-foreground">Past runs</h3>
          <ol aria-label="Past runs" className="flex flex-col gap-2">
            {past.map((r) => (
              <li key={r.id} className="text-sm text-foreground">
                <b>{r.goal}</b>
                <br />
                {r.startKind === "schedule"
                  ? "On a schedule"
                  : "Started by you"}{" "}
                ·{" "}
                <time dateTime={r.startedAt ?? r.createdAt}>
                  {new Date(r.startedAt ?? r.createdAt).toLocaleString(
                    undefined,
                    {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    },
                  )}
                </time>{" "}
                · {r.roundsDone} {r.roundsDone === 1 ? "round" : "rounds"} ·
                Ended: {r.endReason ? END_TEXT[r.endReason] : "unknown"}
                <br />
                {r.roundsDone > 0 && (
                  <a href={`#run-${r.id}`}>See its rounds</a>
                )}
                {!r.outcomeId && r.outcomeDraftFailed && (
                  <>
                    {r.roundsDone > 0 && " · "}
                    The outcome draft failed
                  </>
                )}
                {r.outcomeId && outcomeIds.includes(r.outcomeId) && (
                  <>
                    {r.roundsDone > 0 && " · "}
                    <a href={`#outcome-${r.outcomeId}`}>See its outcome</a>
                  </>
                )}
              </li>
            ))}
          </ol>
          {!noMore && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void showOlder()}
            >
              Show older runs
            </Button>
          )}
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          finalFocus={() => {
            // After a run starts, the trigger is gone: focus the panel instead. Escape
            // and Cancel return to Start a run as before.
            if (!started.current) return true;
            started.current = false;
            return headingRef.current;
          }}
        >
          <DialogTitle>Start a run</DialogTitle>
          <DialogDescription>
            The room works on this goal without you, round after round, until a
            limit is reached or you stop it.
          </DialogDescription>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void start();
            }}
          >
            <label htmlFor={`${id}-goal`}>Goal</label>
            <Textarea
              id={`${id}-goal`}
              value={goal}
              maxLength={1000}
              onChange={(e) => setGoal(e.target.value)}
            />
            <fieldset className="flex flex-wrap gap-3">
              <legend className="text-sm">Limits</legend>
              {(Object.keys(LIMIT_LABEL) as (keyof RunLimits)[]).map((k) => {
                const [min, max] = RUN_LIMIT_BOUNDS[k];
                return (
                  <label
                    key={k}
                    htmlFor={`${id}-${k}`}
                    className="flex flex-col"
                  >
                    <small>
                      {LIMIT_LABEL[k]} ({min.toLocaleString("en")}–
                      {max.toLocaleString("en")})
                    </small>
                    <Input
                      id={`${id}-${k}`}
                      type="number"
                      min={min}
                      max={max}
                      value={limits[k]}
                      onChange={(e) =>
                        setLimits((l) => ({
                          ...l,
                          [k]: Math.min(
                            max,
                            Math.max(min, Number(e.target.value) || min),
                          ),
                        }))
                      }
                    />
                  </label>
                );
              })}
            </fieldset>
            {error && <p role="alert">{error}</p>}
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DialogClose>
              <Button type="submit" disabled={busy || !goal.trim()}>
                {busy ? "Starting…" : "Start the run"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

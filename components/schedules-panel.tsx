"use client";
import { formatDateTime, plural } from "@/lib/format";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { CalendarClock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createSchedule,
  deleteSchedule,
  listRuns,
  listSchedules,
  removeScheduleWebhook,
  runScheduleNow,
  scheduleSettings,
  setScheduleEnabled,
  setSchedulePreapprovals,
  setScheduleWebhook,
  testScheduleWebhook,
  updateSchedule,
} from "@/lib/server/actions/schedules";
import { listToolSources } from "@/lib/server/actions/tools";
import type { RunDTO, ScheduleDTO } from "@/lib/server/schedules/service";
import {
  DEFAULT_RUN_LIMITS,
  RUN_LIMIT_BOUNDS,
} from "@/lib/server/rooms/runs/limits";
import { DAY_NAMES, describeCadence } from "@/lib/schedules/describe";
import {
  goalOutcomeLabel,
  reasonSentence,
  STATUS_LABEL,
} from "@/lib/schedules/reasons";

/**
 * The Schedules tab (012 US1, US3, US7, US10; contracts/runs-inbox.md; T052, T053, T084,
 * T085). A persona's schedules with their next run, state and last runs; a form for the
 * cadence, zone, limits and goal; Run now; the webhook; and, once its review has passed,
 * the read tools a schedule may use without asking.
 *
 * Not a <form>: the persona editor wraps every tab in one. Dialogs render in a portal, but
 * React still bubbles submit events to the editor's form, so buttons act on click.
 */
type Result = { ok: true } | { ok: false; error: { message: string } };
type Kind = ScheduleDTO["cadence"]["kind"];
type ReadTool = { id: string; label: string };

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "every_hours", label: "Every few hours" },
  { kind: "daily", label: "Daily" },
  { kind: "weekdays", label: "Weekdays" },
  { kind: "weekly", label: "Weekly" },
  { kind: "once", label: "Once" },
];
const EVENTS = [
  { value: "completed", label: "Completed" },
  { value: "needs_you", label: "Needs you" },
  { value: "failed", label: "Failed" },
] as const;
const ACTIVE = new Set(["queued", "running"]);

const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};
const zones = (): string[] => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [browserZone()];
  }
};
const sentence = (s: string) => s[0].toUpperCase() + s.slice(1);

type Form = {
  id: string | null;
  name: string;
  instructions: string;
  kind: Kind;
  hours: string;
  at: string;
  days: number[];
  onceAt: string;
  timeZone: string;
  deadline: string;
  cap: string;
  goal: boolean;
  goalText: string;
  maxRuns: string;
  endsOn: string;
  toolIds: string[];
  /** 003: a room schedule's run limits. */
  rounds: string;
  minutes: string;
  tokens: string;
};

function blankForm(): Form {
  return {
    id: null,
    name: "",
    instructions: "",
    kind: "weekdays",
    hours: "6",
    at: "08:00",
    days: [1],
    onceAt: "",
    timeZone: browserZone(),
    deadline: "24",
    cap: "",
    goal: false,
    goalText: "",
    maxRuns: "5",
    endsOn: "",
    toolIds: [],
    rounds: String(DEFAULT_RUN_LIMITS.rounds),
    minutes: String(DEFAULT_RUN_LIMITS.minutes),
    tokens: String(DEFAULT_RUN_LIMITS.tokens),
  };
}

function formFor(s: ScheduleDTO): Form {
  const c = s.cadence;
  return {
    ...blankForm(),
    id: s.id,
    name: s.name,
    instructions: s.instructions,
    kind: c.kind,
    hours: c.kind === "every_hours" ? String(c.hours) : "6",
    at: c.kind === "every_hours" || c.kind === "once" ? "08:00" : c.at,
    days: c.kind === "weekly" ? c.days : [1],
    onceAt: c.kind === "once" ? c.at : "",
    timeZone: s.timeZone,
    deadline: String(s.approvalDeadlineHours),
    cap: s.maxRunsPerDay ? String(s.maxRunsPerDay) : "",
    goal: s.mode === "goal",
    goalText: s.goalText ?? "",
    maxRuns: s.maxRuns ? String(s.maxRuns) : "5",
    endsOn: s.endsAt ? s.endsAt.slice(0, 10) : "",
    toolIds: s.preapprovals.map((p) => p.toolId),
    ...(s.roomRunLimits
      ? {
          rounds: String(s.roomRunLimits.rounds),
          minutes: String(s.roomRunLimits.minutes),
          tokens: String(s.roomRunLimits.tokens),
        }
      : {}),
  };
}

function cadenceOf(f: Form): ScheduleDTO["cadence"] {
  switch (f.kind) {
    case "every_hours":
      return { kind: "every_hours", hours: Number(f.hours) };
    case "weekly":
      return { kind: "weekly", days: f.days, at: f.at };
    case "once":
      return { kind: "once", at: f.onceAt };
    default:
      return { kind: f.kind, at: f.at };
  }
}

/** 003 US4: a persona's schedules, or a room's (each run is a room run). */
export function SchedulesPanel(
  props: { personaId: string } | { roomId: string },
) {
  const personaId = "personaId" in props ? props.personaId : null;
  const roomId = "roomId" in props ? props.roomId : null;
  const target = personaId ? { personaId } : { roomId: roomId! };
  const id = useId();
  const [settings, setSettings] = useState({
    schedulerConfigured: true,
    preapprovalReviewed: false,
  });
  const [schedules, setSchedules] = useState<ScheduleDTO[]>([]);
  const [runs, setRuns] = useState<RunDTO[]>([]);
  const [readTools, setReadTools] = useState<ReadTool[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ScheduleDTO | null>(null);
  const [hookFor, setHookFor] = useState<ScheduleDTO | null>(null);
  const [hook, setHook] = useState({
    url: "",
    events: ["completed", "needs_you", "failed"] as string[],
    content: "link" as "link" | "summary",
  });
  const [secret, setSecret] = useState<string | null>(null);
  const [hookError, setHookError] = useState<string | null>(null);
  const live = useRef(true);

  const fetchLists = useCallback(
    () =>
      Promise.all([
        listSchedules(personaId ? { personaId } : { roomId: roomId! }),
        listRuns({
          ...(personaId ? { personaId } : { roomId: roomId! }),
          filter: "all",
        }),
      ]),
    [personaId, roomId],
  );
  const apply = useCallback(
    ([s, r]: Awaited<ReturnType<typeof fetchLists>>) => {
      if (!live.current) return;
      if (s.ok) setSchedules(s.data);
      else setError(s.error.message);
      if (r.ok) setRuns(r.data);
      setLoaded(true);
    },
    [],
  );
  const reload = useCallback(
    async () => apply(await fetchLists()),
    [apply, fetchLists],
  );

  useEffect(() => {
    live.current = true;
    void scheduleSettings().then((r) => {
      if (live.current && r.ok) setSettings(r.data);
    });
    if (personaId)
      void listToolSources({ personaId }).then((r) => {
        if (!live.current || !r.ok) return;
        setReadTools(
          r.data.flatMap((source) =>
            source.tools
              .filter((t) => t.kind === "read" && t.permission !== "off")
              .map((t) => ({ id: t.id, label: `${t.name} · ${source.name}` })),
          ),
        );
      });
    void fetchLists().then(apply);
    return () => {
      live.current = false;
    };
  }, [personaId, fetchLists, apply]);

  // While a run is starting or going, check back until it settles.
  const active = runs.some((r) => ACTIVE.has(r.status));
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void reload(), 3000);
    return () => clearInterval(t);
  }, [active, reload]);

  async function run(key: string, fn: () => Promise<Result>, done?: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.error.message);
      else if (done) setNotice(done);
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function save(f: Form) {
    setFormError(null);
    // The dialog isn't a <form>, so `required` alone doesn't stop the save; say it here.
    if (f.kind === "once" && !f.onceAt) {
      setFormError("Choose a date and time for a one-time schedule.");
      return;
    }
    setBusy("save");
    try {
      const fields = {
        name: f.name,
        instructions: f.instructions,
        cadence: cadenceOf(f),
        timeZone: f.timeZone,
        approvalDeadlineHours: Number(f.deadline),
        maxRunsPerDay: f.cap ? Number(f.cap) : null,
        mode: f.goal ? "goal" : "recurring",
        goalText: f.goal ? f.goalText : null,
        maxRuns: f.goal ? Number(f.maxRuns) : null,
        endsAt:
          f.goal && f.endsOn
            ? new Date(`${f.endsOn}T23:59:00`).toISOString()
            : null,
        ...(roomId
          ? {
              roomRunLimits: {
                rounds: Number(f.rounds),
                minutes: Number(f.minutes),
                tokens: Number(f.tokens),
              },
            }
          : {}),
      };
      const r = f.id
        ? await updateSchedule({ id: f.id, ...fields })
        : await createSchedule({ ...target, ...fields });
      if (!r.ok) {
        setFormError(r.error.message);
        return;
      }
      if (personaId && settings.preapprovalReviewed) {
        const p = await setSchedulePreapprovals({
          id: r.data.id,
          toolIds: f.toolIds,
        });
        if (!p.ok) {
          setFormError(p.error.message);
          return;
        }
      }
      setForm(null);
      setNotice(f.id ? "Schedule saved." : "Schedule created.");
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function saveHook() {
    if (!hookFor) return;
    setHookError(null);
    setBusy("hook");
    try {
      const r = await setScheduleWebhook({ id: hookFor.id, ...hook });
      if (!r.ok) {
        setHookError(r.error.message);
        return;
      }
      setSecret(r.data.signingSecret);
      setHook((h) => ({ ...h, url: "" }));
      await reload();
    } finally {
      setBusy(null);
    }
  }

  function closeHook() {
    setHookFor(null);
    setSecret(null);
    setHookError(null);
  }

  const update = (patch: Partial<Form>) =>
    setForm((f) => (f ? { ...f, ...patch } : f));

  return (
    <div className="editor-surface">
      <CalendarClock size={28} aria-hidden />
      <h3>Schedules</h3>
      {roomId ? (
        <p>
          Let this room work on a goal at set times while you&apos;re away. Each
          time starts a room run within its limits, and any tool call waits for
          your approval in the Runs inbox.
        </p>
      ) : (
        <p>
          Let this persona do recurring work while you&apos;re away. Each run
          starts a fresh conversation, and every tool call waits for your
          approval in the Runs inbox.
        </p>
      )}
      {!settings.schedulerConfigured && (
        <p role="note">
          Scheduled times won&apos;t run until CRON_SECRET is set on this
          deployment. Run now still works.{" "}
          <a
            href="https://github.com/decision-crafters/Persona-Studio/blob/main/docs/deploy.md"
            target="_blank"
            rel="noreferrer"
          >
            Deploy guide
          </a>
        </p>
      )}
      {personaId && !settings.preapprovalReviewed && (
        <p role="note">
          Pre-approving tools isn&apos;t available yet: it&apos;s waiting for
          its security review. Every tool call in a scheduled run asks you
          first.
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setFormError(null);
          setForm(blankForm());
        }}
      >
        <Plus />
        New schedule
      </Button>

      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <p role="status" className={notice ? undefined : "sr-only"}>
        {notice}
      </p>

      {loaded && schedules.length === 0 && <p>No schedules yet.</p>}

      {schedules.map((s) => {
        const mine = runs.filter((r) => r.scheduleId === s.id).slice(0, 5);
        const state = s.goalOutcome
          ? goalOutcomeLabel(s.goalOutcome, s.runsCount)
          : s.pausedReason === "failures"
            ? "Paused after 3 failed runs"
            : s.pausedReason === "target_missing"
              ? "Paused: its room was deleted"
              : s.pausedReason === "rooms_off"
                ? "Paused: Rooms was turned off"
                : s.enabled
                  ? "Enabled"
                  : "Disabled";
        return (
          <section key={s.id} aria-label={`Schedule ${s.name}`}>
            <h3>
              {s.name} <Badge variant="outline">{state}</Badge>
            </h3>
            <p>{sentence(describeCadence(s.cadence, s.timeZone))}</p>
            <p>
              {s.enabled && s.nextRunAt
                ? `Next run: about ${formatDateTime(s.nextRunAt)}`
                : "No next run"}
            </p>
            {s.roomRunLimits && (
              <p>
                Goal: {s.instructions} · up to {s.roomRunLimits.rounds} rounds,{" "}
                {s.roomRunLimits.minutes} minutes,{" "}
                {s.roomRunLimits.tokens.toLocaleString("en")} tokens
              </p>
            )}
            {s.mode === "goal" && (
              <p>
                Goal: {s.goalText} ·{" "}
                {s.maxRuns === null
                  ? `${plural(s.runsCount, "run")} so far`
                  : `${s.runsCount} of ${plural(s.maxRuns, "run")}`}
                {s.endsAt ? ` · ends ${formatDateTime(s.endsAt)}` : ""}
              </p>
            )}
            {s.webhook && (
              <p>
                Webhook: {s.webhook.host} · {s.webhook.events.join(", ")}
                {s.webhook.content === "summary" ? " · with a summary" : ""}
              </p>
            )}
            {s.preapprovals.length > 0 && (
              <p>
                Pre-approved tools:{" "}
                {s.preapprovals
                  .map(
                    (p) =>
                      `${p.toolName} · ${p.sourceName}${p.state === "needs_review" ? " (Needs review)" : ""}`,
                  )
                  .join(", ")}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-2">
                <Switch
                  checked={s.enabled}
                  aria-labelledby={`${id}-enabled-${s.id}`}
                  disabled={busy !== null}
                  onCheckedChange={(enabled) =>
                    void run(
                      `enable-${s.id}`,
                      () => setScheduleEnabled({ id: s.id, enabled }),
                      enabled ? `${s.name} enabled.` : `${s.name} disabled.`,
                    )
                  }
                />
                <span id={`${id}-enabled-${s.id}`}>Enabled</span>
              </span>
              <Button
                type="button"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    `now-${s.id}`,
                    () => runScheduleNow({ id: s.id }),
                    "Run started. It shows below when it finishes.",
                  )
                }
              >
                Run now
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setFormError(null);
                  setForm(formFor(s));
                }}
              >
                Edit
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setHook({
                    url: "",
                    events: s.webhook?.events ?? [
                      "completed",
                      "needs_you",
                      "failed",
                    ],
                    content: s.webhook?.content ?? "link",
                  });
                  setHookFor(s);
                }}
              >
                Webhook
              </Button>
              {s.webhook && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`test-${s.id}`, async () => {
                      const r = await testScheduleWebhook({ id: s.id });
                      if (r.ok)
                        setNotice(
                          r.data.delivered
                            ? "Test delivered."
                            : "Test not delivered: the address didn't accept it.",
                        );
                      return r;
                    })
                  }
                >
                  Test webhook
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setDeleting(s)}
              >
                Delete
              </Button>
            </div>
            {mine.length > 0 && (
              <>
                <h4>Recent runs</h4>
                <ul>
                  {mine.map((r) => (
                    <li key={r.id}>
                      Run {r.runNumber} · {STATUS_LABEL[r.status]} ·{" "}
                      <time dateTime={r.scheduledFor}>
                        {formatDateTime(r.scheduledFor)}
                      </time>
                      {reasonSentence(r.reason, r.reasonDetail) && (
                        <> · {reasonSentence(r.reason, r.reasonDetail)}</>
                      )}
                      {r.conversationId && (
                        <>
                          {" "}
                          <Link
                            href={`/personas/${s.personaId}/chat/${r.conversationId}`}
                          >
                            Open conversation
                          </Link>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        );
      })}

      <Dialog open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogTitle>
            {form?.id ? "Edit schedule" : "New schedule"}
          </DialogTitle>
          <DialogDescription>
            Times are in the schedule&apos;s time zone. Runs start within about
            15 minutes of their time.
          </DialogDescription>
          {form && (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
                <Input
                  id={`${id}-name`}
                  maxLength={80}
                  value={form.name}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-instructions`}>
                  {roomId ? "Goal" : "Instructions"}
                </FieldLabel>
                <Textarea
                  id={`${id}-instructions`}
                  maxLength={roomId ? 1000 : 4000}
                  value={form.instructions}
                  onChange={(e) => update({ instructions: e.target.value })}
                  placeholder={
                    roomId
                      ? "What should the room work on each time?"
                      : "What should this persona do on each run?"
                  }
                />
              </Field>
              <fieldset>
                <legend>Repeats</legend>
                <div className="flex flex-wrap gap-3">
                  {KINDS.map((k) => (
                    <label key={k.kind} className="flex items-center gap-1">
                      <input
                        type="radio"
                        name={`${id}-kind`}
                        value={k.kind}
                        checked={form.kind === k.kind}
                        onChange={() => update({ kind: k.kind })}
                      />
                      {k.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.kind === "every_hours" && (
                <Field>
                  <FieldLabel htmlFor={`${id}-hours`}>Every (hours)</FieldLabel>
                  <Input
                    id={`${id}-hours`}
                    type="number"
                    min={1}
                    max={24}
                    value={form.hours}
                    onChange={(e) => update({ hours: e.target.value })}
                  />
                </Field>
              )}
              {form.kind === "weekly" && (
                <fieldset>
                  <legend>Days</legend>
                  <div className="flex flex-wrap gap-3">
                    {DAY_NAMES.map((d, i) => (
                      <label key={d} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={form.days.includes(i)}
                          onChange={(e) =>
                            update({
                              days: e.target.checked
                                ? [...form.days, i]
                                : form.days.filter((x) => x !== i),
                            })
                          }
                        />
                        {d}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {(form.kind === "daily" ||
                form.kind === "weekdays" ||
                form.kind === "weekly") && (
                <Field>
                  <FieldLabel htmlFor={`${id}-at`}>Time</FieldLabel>
                  <Input
                    id={`${id}-at`}
                    type="time"
                    value={form.at}
                    onChange={(e) => update({ at: e.target.value })}
                  />
                </Field>
              )}
              {form.kind === "once" && (
                <Field>
                  <FieldLabel htmlFor={`${id}-once`}>Date and time</FieldLabel>
                  <Input
                    id={`${id}-once`}
                    type="datetime-local"
                    required
                    value={form.onceAt}
                    onChange={(e) => update({ onceAt: e.target.value })}
                  />
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor={`${id}-zone`}>Time zone</FieldLabel>
                <select
                  id={`${id}-zone`}
                  value={form.timeZone}
                  onChange={(e) => update({ timeZone: e.target.value })}
                >
                  {zones().map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-deadline`}>
                  Approval deadline (hours)
                </FieldLabel>
                <Input
                  id={`${id}-deadline`}
                  type="number"
                  min={1}
                  max={168}
                  value={form.deadline}
                  onChange={(e) => update({ deadline: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-cap`}>
                  Daily limit (optional)
                </FieldLabel>
                <Input
                  id={`${id}-cap`}
                  type="number"
                  min={1}
                  max={24}
                  value={form.cap}
                  onChange={(e) => update({ cap: e.target.value })}
                />
              </Field>
              {roomId && (
                <fieldset className="flex flex-wrap gap-3">
                  <legend>Run limits</legend>
                  {(
                    [
                      ["rounds", "Rounds"],
                      ["minutes", "Minutes"],
                      ["tokens", "Tokens"],
                    ] as const
                  ).map(([k, label]) => {
                    const [min, max] = RUN_LIMIT_BOUNDS[k];
                    return (
                      <Field key={k}>
                        <FieldLabel htmlFor={`${id}-${k}`}>
                          {label} ({min.toLocaleString("en")}–
                          {max.toLocaleString("en")})
                        </FieldLabel>
                        <Input
                          id={`${id}-${k}`}
                          type="number"
                          min={min}
                          max={max}
                          value={form[k]}
                          onChange={(e) => update({ [k]: e.target.value })}
                        />
                      </Field>
                    );
                  })}
                </fieldset>
              )}
              {personaId && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.goal}
                    onChange={(e) => update({ goal: e.target.checked })}
                  />
                  Repeat until a goal is met
                </label>
              )}
              {personaId && form.goal && (
                <>
                  <Field>
                    <FieldLabel htmlFor={`${id}-goal`}>Goal</FieldLabel>
                    <Textarea
                      id={`${id}-goal`}
                      maxLength={2000}
                      value={form.goalText}
                      onChange={(e) => update({ goalText: e.target.value })}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${id}-max`}>Maximum runs</FieldLabel>
                    <Input
                      id={`${id}-max`}
                      type="number"
                      min={1}
                      max={20}
                      value={form.maxRuns}
                      onChange={(e) => update({ maxRuns: e.target.value })}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${id}-ends`}>
                      End date (optional)
                    </FieldLabel>
                    <Input
                      id={`${id}-ends`}
                      type="date"
                      value={form.endsOn}
                      onChange={(e) => update({ endsOn: e.target.value })}
                    />
                  </Field>
                </>
              )}
              {personaId && settings.preapprovalReviewed && (
                <fieldset>
                  <legend>Tools this schedule may use without asking</legend>
                  {readTools.length === 0 ? (
                    <p>
                      No enabled read tools. Enable one on the Tools tab first.
                    </p>
                  ) : (
                    readTools.map((t) => (
                      <label key={t.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={form.toolIds.includes(t.id)}
                          onChange={(e) =>
                            update({
                              toolIds: e.target.checked
                                ? [...form.toolIds, t.id]
                                : form.toolIds.filter((x) => x !== t.id),
                            })
                          }
                        />
                        {t.label}
                      </label>
                    ))
                  )}
                  <small>
                    Only read tools can be pre-approved. Write tools always ask.
                  </small>
                </fieldset>
              )}
              {formError && (
                <p role="alert" className="text-destructive">
                  {formError}
                </p>
              )}
            </FieldGroup>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              disabled={busy === "save"}
              onClick={() => form && void save(form)}
            >
              {busy === "save" ? "Saving…" : "Save schedule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={hookFor !== null} onOpenChange={(o) => !o && closeHook()}>
        <DialogContent>
          <DialogTitle>Send results to a webhook</DialogTitle>
          <DialogDescription>
            A signed message with the persona, schedule, status and a link.
            Never your knowledge, tool results or memories.
          </DialogDescription>
          {secret ? (
            <Field>
              <FieldLabel htmlFor={`${id}-secret`}>Signing secret</FieldLabel>
              <Input
                id={`${id}-secret`}
                readOnly
                value={secret}
                onFocus={(e) => e.currentTarget.select()}
                aria-describedby={`${id}-secret-hint`}
              />
              <small id={`${id}-secret-hint`}>
                Copy it now: it won&apos;t be shown again. Use it to check the
                X-Persona-Studio-Signature header.
              </small>
            </Field>
          ) : (
            <FieldGroup>
              {hookFor?.webhook && (
                <p>
                  Now sending to {hookFor.webhook.host}. Saving a new address
                  replaces it and its secret.
                </p>
              )}
              <Field>
                <FieldLabel htmlFor={`${id}-hook-url`}>Webhook URL</FieldLabel>
                <Input
                  id={`${id}-hook-url`}
                  type="url"
                  value={hook.url}
                  onChange={(e) => setHook({ ...hook, url: e.target.value })}
                  placeholder="https://hooks.example.com/…"
                />
              </Field>
              <fieldset>
                <legend>Send when a run</legend>
                <div className="flex flex-wrap gap-3">
                  {EVENTS.map((ev) => (
                    <label key={ev.value} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={hook.events.includes(ev.value)}
                        onChange={(e) =>
                          setHook({
                            ...hook,
                            events: e.target.checked
                              ? [...hook.events, ev.value]
                              : hook.events.filter((x) => x !== ev.value),
                          })
                        }
                      />
                      {ev.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>Content</legend>
                {(
                  [
                    ["link", "Link only"],
                    ["summary", "Link and a short summary"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-1">
                    <input
                      type="radio"
                      name={`${id}-content`}
                      checked={hook.content === value}
                      onChange={() => setHook({ ...hook, content: value })}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              {hookError && (
                <p role="alert" className="text-destructive">
                  {hookError}
                </p>
              )}
            </FieldGroup>
          )}
          <DialogFooter>
            {secret ? (
              <Button type="button" onClick={closeHook}>
                Done
              </Button>
            ) : (
              <>
                {hookFor?.webhook && (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      const s = hookFor;
                      closeHook();
                      void run(
                        `hook-off-${s.id}`,
                        () => removeScheduleWebhook({ id: s.id }),
                        "Webhook removed.",
                      );
                    }}
                  >
                    Remove webhook
                  </Button>
                )}
                <DialogClose render={<Button variant="outline" />}>
                  Cancel
                </DialogClose>
                <Button
                  type="button"
                  disabled={busy === "hook" || !hook.url.trim()}
                  onClick={() => void saveHook()}
                >
                  {busy === "hook" ? "Saving…" : "Save webhook"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
      >
        <DialogContent>
          <DialogTitle>Delete {deleting?.name}?</DialogTitle>
          <DialogDescription>
            It won&apos;t run again. Past runs and their conversations are kept.
          </DialogDescription>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                const s = deleting;
                setDeleting(null);
                if (s)
                  void run(
                    `delete-${s.id}`,
                    () => deleteSchedule({ id: s.id }),
                    `${s.name} deleted.`,
                  );
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";
import {
  Check,
  ChevronDown,
  CircleAlert,
  Loader2,
  Search,
  ShieldQuestion,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import type { ToolDecision } from "@/lib/tool-calls";
import type { Persona, ToolCall } from "@/lib/types";
import { LocalTime } from "@/components/local-time";

function formatValue(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}
/** " · 10:15" in the viewer's time, or nothing while the decision time isn't loaded. */
const at = (iso?: string) =>
  iso ? (
    <>
      {" · "}
      <LocalTime iso={iso} />
    </>
  ) : null;

function ArgsTable({ args }: { args: Record<string, unknown> }) {
  const entries = Object.entries(args);
  if (!entries.length)
    return <p className="text-xs text-muted-foreground">No arguments.</p>;
  return (
    <dl className="tool-args grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs">
      {entries.map(([key, value]) => {
        const text = formatValue(value);
        return (
          <div key={key} className="contents">
            <dt className="font-mono text-muted-foreground">{key}</dt>
            <dd className="min-w-0 break-words">
              {text.length > 120 ? (
                <details>
                  <summary className="cursor-pointer">
                    {text.slice(0, 120)}…
                  </summary>
                  <pre className="whitespace-pre-wrap">{text}</pre>
                </details>
              ) : (
                text
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ResultBlock({
  result,
  open = false,
}: {
  result: unknown;
  open?: boolean;
}) {
  return (
    <details className="mt-2" open={open}>
      <summary className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
        <ChevronDown size={12} aria-hidden />
        Result
      </summary>
      <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-black/30 p-2 text-[11px] leading-relaxed">
        {JSON.stringify(result, null, 2)}
      </pre>
    </details>
  );
}

export function ToolCallCard({
  call,
  persona,
  onDecide,
}: {
  call: ToolCall;
  persona: Persona;
  onDecide: (toolCallId: string, decision: ToolDecision) => void;
}) {
  const label = `${call.toolName} · ${call.sourceName}`;
  // The requesting persona as the server recorded it (FR-022); demo data falls back.
  const requester = call.personaName ?? persona.name;

  // Demo read calls that ran without a card keep the compact summary. Live calls
  // always have an approval (R3: every call is approved, C-11).
  if (call.kind === "read" && !call.approvalId && call.status !== "pending") {
    return (
      <details className="tool-call" data-status={call.status}>
        <summary>
          <Search size={13} aria-hidden />
          <span>
            Used {label}
            {call.status !== "completed" && ` · ${call.status}`}
          </span>
          <Badge variant="outline">read</Badge>
        </summary>
        <div className="pt-3">
          <ArgsTable args={call.args} />
          {call.result !== undefined && <ResultBlock result={call.result} />}
        </div>
      </details>
    );
  }

  const header = (
    <div className="flex items-center gap-2">
      <Portrait persona={persona} size={24} />
      <span>
        <b>{requester}</b> {call.status === "pending" ? "wants to use" : "·"}{" "}
        {call.toolName} from {call.sourceName}
      </span>
      <Badge variant="outline" className="ml-auto">
        {call.kind}
      </Badge>
    </div>
  );

  if (call.status === "pending") {
    return (
      <section
        className="approval-card tool-approval"
        style={personaStyle(persona)}
        aria-label={`${requester} requests approval: ${label}`}
        data-status="pending"
      >
        {header}
        <p className="flex items-center gap-1">
          <ShieldQuestion size={13} aria-hidden />
          Nothing runs until you approve.
        </p>
        {/* Any tool that isn't read-only can change data, including "unknown" ones (R11). */}
        {call.kind !== "read" && (
          <p role="note" data-kind={call.kind}>
            <b>This can change data in {call.sourceName}.</b> Check the details
            below. If you approve, it runs once.
          </p>
        )}
        {call.earlyNote && <p role="note">{call.earlyNote}</p>}
        <ArgsTable args={call.args} />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onDecide(call.id, "approve")}>
            <Check data-icon="inline-start" />
            Approve
          </Button>
          {/* 027 T022: shown only with an offer, and never the default. */}
          {call.grantOffer ? (
            <Button
              size="sm"
              variant="outline"
              // The label is long: it wraps inside the card at 360 px (CodeRabbit, #138).
              className="h-auto min-h-7 max-w-full py-1 text-left whitespace-normal"
              onClick={() => onDecide(call.id, "approve-session")}
            >
              <Check data-icon="inline-start" />
              Approve, and allow for the rest of this session (up to{" "}
              {call.grantOffer} {call.grantOffer === 1 ? "call" : "calls"})
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            onClick={() => onDecide(call.id, "decline")}
          >
            <X data-icon="inline-start" />
            Decline
          </Button>
        </div>
        <span className="sr-only" role="status" aria-live="polite">
          Pending approval: {label}
        </span>
      </section>
    );
  }

  const status =
    call.status === "running" ? (
      <>
        <Loader2 size={13} className="animate-spin" aria-hidden />
        Running…
      </>
    ) : call.decidedBy === "deadline" ? (
      // 012 FR-023: the approval wasn't answered in time; nothing ran, no buttons.
      <>
        <X size={13} aria-hidden />
        Expired, not run{at(call.decidedAt)}
      </>
    ) : (call.decidedBy === "room" ||
        call.decidedBy === "session" ||
        call.decidedBy === "automatic") &&
      call.status === "completed" ? (
      // 022 FR-010: a room's read tool that ran without a card; the room's mark only for
      // calls the server recorded as the room's.
      <>
        <Check size={13} aria-hidden />
        {call.decisionNote} · completed
      </>
    ) : call.decidedBy === "schedule" && call.status === "completed" ? (
      // 012 FR-021: a read tool the owner pre-approved for this schedule.
      <>
        <Check size={13} aria-hidden />
        {call.decisionNote} · completed
      </>
    ) : call.status === "completed" ? (
      <>
        <Check size={13} aria-hidden />
        Approved by you{at(call.decidedAt)} · completed
      </>
    ) : call.status === "declined" ? (
      <>
        <X size={13} aria-hidden />
        Declined by you{at(call.decidedAt)} · nothing ran
      </>
    ) : call.status === "failed" ? (
      <>
        <CircleAlert size={13} aria-hidden />
        {call.decidedBy === "schedule" ||
        call.decidedBy === "room" ||
        call.decidedBy === "session" ||
        call.decidedBy === "automatic" ? (
          <>{call.decisionNote} · failed</>
        ) : call.approvalId ? (
          <>Approved by you{at(call.decidedAt)} · failed</>
        ) : (
          "Failed"
        )}
        {call.error ? `: ${call.error}` : " · no changes confirmed"}
      </>
    ) : (
      <>Approved{at(call.decidedAt)}</>
    );

  return (
    <section
      className="tool-call tool-decided"
      style={personaStyle(persona)}
      aria-label={label}
      data-status={call.status}
    >
      {header}
      {call.approvalId && <ArgsTable args={call.args} />}
      <p
        className="mt-2 flex items-center gap-1"
        role="status"
        aria-live="polite"
      >
        {status}
      </p>
      {(call.status === "completed" || call.status === "failed") &&
        call.result !== undefined && <ResultBlock result={call.result} />}
    </section>
  );
}

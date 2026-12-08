import type { ToolCall } from "../types";
import type { ApprovalDescriptor, PersonaUIMessage } from "./types";

/**
 * 022: the reason a room's pre-approved call carries (FR-010). The server's decision uses this
 * string, and the card reads it to say who decided the call.
 */
export const ROOM_PREAPPROVAL_REASON = "Pre-approved for this room";

/**
 * 027: the reason a call run under a session grant carries (FR-014). As with the room's, the
 * text alone earns no mark: only calls the server lists as decided by a session grant do.
 */
export const SESSION_GRANT_REASON = "Allowed for this session";

/** 027: what a card says when a session grant sent the call back to you (FR-010, FR-011). */
export const EARLY_NOTES: Record<
  NonNullable<ApprovalDescriptor["earlyReason"]>,
  string
> = {
  copied_passage:
    "This request repeats words from another reply or a tool result.",
  too_long: "This request is too long to run without your approval.",
  allowance_used: "This tool has used its calls for this session.",
};

/**
 * Maps AI SDK dynamic tool parts onto the `ToolCall` view model the approval card
 * renders (T084). The card's persona, tool and source come from the server's
 * `approvalDescriptor`, so they survive a reload; the decision time is added by the
 * server when it records the owner's decision (T085).
 *
 * Ids match the `tool_calls` row id (`{conversationId}:{toolCallId}`), which is also
 * what tool-result citations point to.
 */
type ToolPart = Extract<
  PersonaUIMessage["parts"][number],
  { type: "dynamic-tool" }
>;

export function toolCallViewId(conversationId: string, toolCallId: string) {
  return `${conversationId}:${toolCallId}`;
}

function status(part: ToolPart, streaming: boolean): ToolCall["status"] {
  switch (part.state) {
    case "approval-requested":
      return "pending";
    case "approval-responded":
      return part.approval.approved
        ? streaming
          ? "running"
          : "approved"
        : "declined";
    case "output-available":
      return "completed";
    case "output-error":
      return "failed";
    case "output-denied":
      return "declined";
    default:
      return "running";
  }
}

export function toolCallFromPart(
  part: ToolPart,
  ctx: {
    conversationId: string;
    personaId: string;
    streaming?: boolean;
    /**
     * 022: the calls the server recorded as decided by the room (`tool_calls.decided_by`),
     * by the model's call id. Only these show the room's mark (the owner's #104 review).
     */
    roomDecided?: ReadonlySet<string>;
    /** 027: the calls the server recorded as run under a session grant, by call id. */
    sessionDecided?: ReadonlySet<string>;
  },
): ToolCall {
  const approval = "approval" in part ? part.approval : undefined;
  const d = (approval?.descriptor ?? {}) as Partial<ApprovalDescriptor>;
  const [, fallbackTool] = part.toolName.split("__");
  return {
    id: toolCallViewId(ctx.conversationId, part.toolCallId),
    approvalId: approval?.id,
    personaId: d.personaId ?? ctx.personaId,
    personaName: d.personaName,
    toolName: d.toolName ?? fallbackTool ?? part.toolName,
    sourceName: d.toolSourceName ?? part.toolName.split("__")[0],
    kind: d.kind === "read" ? "read" : "write",
    args: (part.input ?? {}) as Record<string, unknown>,
    status: status(part, ctx.streaming ?? false),
    ...(part.state === "output-available" ? { result: part.output } : {}),
    ...(part.state === "output-error" ? { error: part.errorText } : {}),
    ...(d.decidedAt ? { decidedAt: d.decidedAt } : {}),
    ...(part.state === "approval-requested"
      ? {
          ...(d.earlyReason && EARLY_NOTES[d.earlyReason]
            ? { earlyNote: EARLY_NOTES[d.earlyReason] }
            : {}),
          ...(grantAllowance(d.grantOffer)
            ? { grantOffer: grantAllowance(d.grantOffer) }
            : {}),
        }
      : decision(
          approval as
            | { approved: boolean; reason?: string; isAutomatic?: boolean }
            | undefined,
          d as { decidedBy?: string },
          !!ctx.roomDecided?.has(part.toolCallId),
          !!ctx.sessionDecided?.has(part.toolCallId),
        )),
  };
}

/**
 * 012: who decided a call. The approval deadline marks its descriptor (`decidedBy:
 * "deadline"`, see schedules/expire.ts); a schedule's pre-approval is an automatic
 * approval whose reason names the schedule. A room's (022) is one the server lists as
 * decided by the room (`roomDecided`); its reason text alone marks nothing. Anything else
 * was the owner on the card.
 */
function decision(
  approval:
    { approved: boolean; reason?: string; isAutomatic?: boolean } | undefined,
  d: { decidedBy?: string },
  roomDecided: boolean,
  sessionDecided = false,
): Pick<ToolCall, "decidedBy" | "decisionNote"> {
  if (!approval) return {};
  if (roomDecided)
    return { decidedBy: "room", decisionNote: ROOM_PREAPPROVAL_REASON };
  // 027 R8: the server lists the call as granted, or put the mark on the call's descriptor
  // itself (a chat's stream and its saved message). The reason text alone earns nothing.
  if (sessionDecided || d.decidedBy === "session")
    return { decidedBy: "session", decisionNote: SESSION_GRANT_REASON };
  if (d.decidedBy === "deadline")
    return { decidedBy: "deadline", decisionNote: "Expired, not run" };
  // 022: the reason text alone never earns the room's mark; it isn't a schedule's either.
  if (
    approval.reason === ROOM_PREAPPROVAL_REASON ||
    approval.reason === SESSION_GRANT_REASON
  )
    return { decidedBy: "automatic", decisionNote: "Ran without a card" };
  if (
    approval.isAutomatic ||
    /^Pre-approved by schedule /.test(approval.reason ?? "")
  )
    return {
      decidedBy: "schedule",
      decisionNote: approval.reason ?? "Pre-approved by a schedule",
    };
  return { decidedBy: "owner" };
}

export function toolCallsFromMessages(
  messages: PersonaUIMessage[],
  ctx: {
    conversationId: string;
    personaId: string;
    streaming?: boolean;
    /**
     * 022: the calls the server recorded as decided by the room (`tool_calls.decided_by`),
     * by the model's call id. Only these show the room's mark (the owner's #104 review).
     */
    roomDecided?: ReadonlySet<string>;
    /** 027: see `toolCallFromPart`. */
    sessionDecided?: ReadonlySet<string>;
  },
): ToolCall[] {
  const last = messages.at(-1);
  return messages.flatMap((m) =>
    m.parts.flatMap((p) =>
      p.type === "dynamic-tool"
        ? [
            toolCallFromPart(p, {
              ...ctx,
              streaming: !!ctx.streaming && m === last,
            }),
          ]
        : [],
    ),
  );
}

/** Approval responses the server hasn't seen yet (the request body for `approvals`). */
/** A descriptor's offer, as a whole number of calls (1 to 100), or nothing. */
function grantAllowance(offer: unknown): number | undefined {
  const n = (offer as { allowance?: unknown } | null | undefined)?.allowance;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 100
    ? n
    : undefined;
}

/**
 * 027 T022: the AI SDK's approval answer has no place for a grant, so the page keeps the ids
 * of the cards the owner approved for the session and adds `grant: true` to those answers.
 * Only approvals carry it; the server re-checks everything.
 */
export function withGrants<T extends { approvalId: string; approved: boolean }>(
  approvals: T[],
  granted: ReadonlySet<string>,
): (T & { grant?: true })[] {
  return approvals.map((a) =>
    a.approved && granted.has(a.approvalId) ? { ...a, grant: true } : a,
  );
}

export function pendingApprovalResponses(
  message: PersonaUIMessage | undefined,
) {
  if (!message || message.role !== "assistant") return [];
  return message.parts.flatMap((p) =>
    p.type === "dynamic-tool" && p.state === "approval-responded"
      ? [
          {
            approvalId: p.approval.id,
            approved: p.approval.approved,
            ...(p.approval.reason ? { reason: p.approval.reason } : {}),
          },
        ]
      : [],
  );
}

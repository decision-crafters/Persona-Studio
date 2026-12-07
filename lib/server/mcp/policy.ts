import type { ToolApprovalStatus } from "ai";
import {
  ROOM_PREAPPROVAL_REASON,
  SESSION_GRANT_REASON,
} from "@/lib/chat/tool-view";

/**
 * Tool classification and approval policy (research R8, T079), with the R3 rules from
 * spec clarification 2026-11-03 (roadmap C-11):
 * - every exposed tool call needs the user's approval (`auto` is not offered). The one
 *   exception (012, C-11 as amended, pending review) is a read tool the owner pre-approved
 *   for one schedule, in that schedule's runs only: see `scheduleApprovalFor`;
 * - R3 allowed only `read` tools. Since R11 (2026-11-07, after the 009 write-tool review
 *   passed), `write` and `unknown` tools can also be enabled, at needs-approval only, via
 *   `WRITE_TOOLS_REVIEWED` below. Tools set to off are never given to the model.
 */
export type ToolKind = "read" | "write" | "unknown";

/**
 * The write-tool gate (009 FR-005/FR-006, threat-model P5). Write and unknown tools can be
 * enabled, always behind an approval card, only after the write-tool security review in
 * specs/009-security-hardening/reviews/write-tools.md says "passed".
 *
 * This is a literal in code on purpose: only a reviewed PR that links the passed review
 * record may change it (stage R11). Nothing in the environment, the database or content can
 * switch it on.
 *
 * R11 (2026-11-07): switched on after the review passed (owner comment reviews of #27 and
 * #29). A test ties it to the record: it may be true only while the record says "passed".
 */
export const WRITE_TOOLS_REVIEWED = true;

const REVIEW_PENDING =
  "Write and unknown tools stay off until the write-tool security review passes (specs/009-security-hardening/reviews/write-tools.md).";
export type ToolPermission = "auto" | "approval" | "off";
export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
};

/** Annotations are untrusted hints: only an explicit `readOnlyHint: true` makes a read tool. */
export function classifyTool(
  annotations: ToolAnnotations | undefined,
): ToolKind {
  if (
    annotations?.readOnlyHint === true &&
    annotations.destructiveHint !== true
  )
    return "read";
  if (annotations?.readOnlyHint === false || annotations?.destructiveHint)
    return "write";
  return "unknown";
}

/** Permissions the owner may choose for a tool of this kind. "Automatic" is never offered. */
export function allowedPermissions(kind: ToolKind): ToolPermission[] {
  if (kind === "read") return ["approval", "off"];
  return WRITE_TOOLS_REVIEWED ? ["approval", "off"] : ["off"];
}

/** Why a permission is refused, or null when it is allowed. */
export function permissionError(
  kind: ToolKind,
  permission: ToolPermission,
): string | null {
  if (allowedPermissions(kind).includes(permission)) return null;
  if (permission === "auto")
    return "Automatic isn't available yet: every tool call needs your approval.";
  return REVIEW_PENDING;
}

export type PolicyTool = {
  kind: ToolKind;
  permission: ToolPermission;
  drifted: boolean;
  sourceEnabled: boolean;
};

/** Whether the model may see this tool at all (FR-021, C-11). */
export function isExposed(t: PolicyTool): boolean {
  return (
    t.sourceEnabled &&
    !t.drifted &&
    (t.kind === "read" || WRITE_TOOLS_REVIEWED) &&
    (t.permission === "approval" || t.permission === "auto")
  );
}

/**
 * The approval decision for a call to `t`. Exposed tools always wait for the user
 * (a stored `auto` from an older build is treated as `approval`). Anything else is
 * denied without running, as a second line of defense behind `isExposed`.
 */
export function approvalFor(t: PolicyTool | undefined): ToolApprovalStatus {
  if (t && isExposed(t)) return { type: "user-approval" };
  return {
    type: "denied",
    reason: "This tool isn't enabled for this persona.",
  };
}

/**
 * The schedule pre-approval gate (012 FR-021, FR-022; threat-model SR5; amends C-11).
 * A read tool the owner pre-approved for one schedule may run without a card in that
 * schedule's runs, only after the owner's recorded review in
 * specs/012-scheduled-runs/reviews/preapproval.md says "passed" (Q14).
 *
 * A literal in code on purpose, like `WRITE_TOOLS_REVIEWED`: only a reviewed PR that links
 * the passed record may change it, and a test ties it to that record.
 */
export const SCHEDULE_PREAPPROVAL_REVIEWED = true;

/**
 * The room read pre-approval gate (022 FR-018; amends C-11 and threat row RM1; Q14). With it
 * on, a read tool on a room's confirmed list may run without a card in an independent round
 * the owner started, within that round's limits. Off until the owner's recorded review in
 * specs/022-room-read-preapproval/reviews/preapproval.md says "passed" and the owner has
 * accepted FR-019's risk in writing.
 *
 * A literal in code on purpose, like the gates above: only a reviewed PR that links the
 * passed record may change it, and a test ties it to that record. Set to false again, it is
 * the off switch for every room.
 */
export const ROOM_READ_PREAPPROVAL_REVIEWED = true;

/**
 * The session read grant gate (027 FR-023; amends C-11 and threat row RM1; Q14). With it on, a
 * read tool's card may offer "Approve, and allow for the rest of this session", and calls the
 * grant covers run without a card within its allowance. Off until the owner's recorded review in
 * specs/027-session-read-grants/reviews/grant.md says "passed" and the owner has accepted
 * FR-024's risk in writing.
 *
 * A literal in code on purpose, like the gates above: only a reviewed PR that links the passed
 * record may change it, and a test ties it to that record. Set to false again, it is the off
 * switch for every chat and room.
 */
export const SESSION_READ_GRANT_REVIEWED = false;

/**
 * 027 FR-008: the cumulative allowance after each grant the owner makes for one persona's tool
 * in one session: 25, then 50 more, then the rest of 100. Each grant counts its card's call.
 */
export const GRANT_STEPS = [25, 75, 100] as const;

/** 027 FR-004: a chat's or a room's own session ends after this long with no activity. */
export const GRANT_IDLE_MS = 30 * 60_000;

/**
 * 027 FR-011: a granted call whose arguments repeat this many consecutive words from another
 * member's reply or a tool result in the session gets a card.
 */
export const PASSAGE_WORDS = 8;

/** A schedule's pre-approval of one tool, as stored and as the tool is defined now. */
export type SchedulePreapproval = {
  scheduleName: string;
  /** The tool's fingerprint when the owner pre-approved it. */
  grantedFingerprint: string;
  /** The tool's fingerprint now (the live definition matched it). */
  currentFingerprint: string;
};

/** Whether a pre-approval still applies to `t` (read, exposed, same definition, reviewed). */
export function preapprovalApplies(
  t: PolicyTool | undefined,
  pre: SchedulePreapproval | undefined,
  reviewed: boolean,
): boolean {
  return (
    reviewed &&
    !!t &&
    !!pre &&
    t.kind === "read" &&
    isExposed(t) &&
    pre.grantedFingerprint !== "" &&
    pre.grantedFingerprint === pre.currentFingerprint
  );
}

/**
 * The approval decision for a call in a scheduled run. Approved without a card only when
 * the pre-approval applies; otherwise exactly `approvalFor` (a card, or denied). The
 * caller passes the review literal, and builds `pre` on the server from the run's own row.
 */
export function scheduleApprovalFor(
  t: PolicyTool | undefined,
  pre: SchedulePreapproval | undefined,
  reviewed: boolean,
): ToolApprovalStatus {
  if (preapprovalApplies(t, pre, reviewed))
    return {
      type: "approved",
      reason: `Pre-approved by schedule ${pre!.scheduleName}`,
    };
  return approvalFor(t);
}

/**
 * The research run grant gate (007 research R4; amends roadmap C-11; Q14). With the owner's
 * grant, a research run calls its one search tool up to its search limit without a card,
 * for that run only. A literal in code, like the gates above: only a reviewed PR that links
 * the passed record (specs/007-research-runs/reviews/run-grant.md) may change it, and a
 * test ties it to that record.
 */
export const RESEARCH_RUN_GRANT_REVIEWED = true;

/**
 * The fallback reader grant gate (007 US5, research R14; Q14). With the owner's grant, a
 * research run calls its one page reader without a card, only for pages the built-in
 * reader couldn't read, at most once per page and within the run's page limit. On: the
 * owner's Q14 review passed (#154, 2026-11-21), recorded in
 * specs/007-research-runs/reviews/reader-grant.md; a test ties this literal to it.
 */
export const RESEARCH_READER_GRANT_REVIEWED = true;

/**
 * The source finder grant gate (007 US5, research R14; Q14). With the owner's grant, a
 * research run calls its one source finder once (and, for an async finder, its status
 * tool until it finishes or 5 minutes pass) without a card. On: the owner's Q14 review
 * passed (#155, 2026-11-21), recorded in specs/007-research-runs/reviews/finder-grant.md;
 * a test ties this literal to it.
 */
export const RESEARCH_FINDER_GRANT_REVIEWED = true;

/**
 * The room-run approval pause gate (003 US2, research R4; Q14). With it on, a room whose
 * members have tools can run: a tool call pauses the whole run until the owner decides
 * (from the room or the Runs inbox), and the deadline ends it. On since the owner's review
 * passed (#173, specs/003-persona-runs/reviews/run-approvals.md); a test ties this literal
 * to the record. While it's off, such a room can't start a run.
 */
export const ROOM_RUN_APPROVALS_REVIEWED = true;

/**
 * The room-run controls gate (003 US3, research R5, R6; Q14): the typing pause and the
 * facilitator's goal-met signal. With it off, typing pings change nothing and no turn is
 * offered `report_goal_met`. On since the owner's review passed (#175,
 * specs/003-persona-runs/reviews/run-controls.md); a test ties it to the record.
 */
export const ROOM_RUN_CONTROLS_REVIEWED = true;

/**
 * Whether a tool can be a research run's search tool, and whether it needs the run grant.
 * Exposed read or unknown tools only; write tools are never given to a run. A tool stored
 * as `auto` (never offered today) is the only one that skips the grant.
 */
export function researchSearchTool(t: PolicyTool): {
  eligible: boolean;
  needsGrant: boolean;
} {
  const eligible = t.kind !== "write" && isExposed(t);
  return {
    eligible,
    needsGrant: !(t.kind === "read" && t.permission === "auto"),
  };
}

/** Whether a run's grant still applies: eligible, same definition, and the gate is on. */
export function runGrantApplies(
  t: PolicyTool | undefined,
  grantedFingerprint: string | null | undefined,
  currentFingerprint: string | null | undefined,
  reviewed: boolean,
): boolean {
  return (
    reviewed &&
    !!t &&
    researchSearchTool(t).eligible &&
    !!grantedFingerprint &&
    grantedFingerprint === currentFingerprint
  );
}

/** The internal memory tool (T092). Not an MCP tool: MCP names are always `source__tool`. */
export const PROPOSE_MEMORY_TOOL = "propose_memory";

/**
 * The internal run-notes tool (012 FR-037). Offered only in a scheduled run; it writes that
 * run's own summary and note, which the next run reads as untrusted notes (SR12).
 */
export const RECORD_RUN_NOTES_TOOL = "record_run_notes";

/**
 * The internal schedule-proposal tool (012 FR-039). It only writes a proposal; the owner's
 * decision on the proposal card is its approval (SR13).
 */
export const PROPOSE_SCHEDULE_TOOL = "propose_schedule";

/**
 * The internal Drive document proposal tool (006 US5, FR-019). It only writes a `proposed`
 * creation; nothing is created in Drive until the owner approves the proposal card and
 * confirms the save, which is its approval (Q14 review).
 */
export const PROPOSE_DRIVE_DOCUMENT_TOOL = "propose_drive_document";

/**
 * The internal goal-met tool (003 FR-019, research R6). Offered only in the facilitator's
 * closing turn of a room run's round, behind ROOM_RUN_CONTROLS_REVIEWED. Its only effect:
 * the run ends after that round and drafts an outcome the owner decides on.
 */
export const REPORT_GOAL_MET_TOOL = "report_goal_met";

/**
 * Built-in artifact proposal tools (011 US2, C-11, Q14). They only write an
 * `artifact_proposals` row. Nothing is saved until the owner approves the card.
 * On since the owner's review passed (#182,
 * specs/011-artifacts/reviews/artifact-proposals.md); a test ties this literal
 * to the record. While it's off, the tools are not offered and a decision is refused.
 */
export const PROPOSE_ARTIFACT_TOOL = "propose_artifact";
export const PROPOSE_ARTIFACT_REVISION_TOOL = "propose_artifact_revision";
export const ARTIFACT_PROPOSALS_REVIEWED = true;

/** The proposal tools offered to a persona. Empty while the review gate is off. */
export function artifactProposalToolNames(
  reviewed = ARTIFACT_PROPOSALS_REVIEWED,
): string[] {
  return reviewed
    ? [PROPOSE_ARTIFACT_TOOL, PROPOSE_ARTIFACT_REVISION_TOOL]
    : [];
}

/** Built-in tools that need no card: they change nothing the owner hasn't seen. */
const CARDLESS_TOOLS = new Set([
  PROPOSE_MEMORY_TOOL,
  RECORD_RUN_NOTES_TOOL,
  PROPOSE_SCHEDULE_TOOL,
  PROPOSE_DRIVE_DOCUMENT_TOOL,
  REPORT_GOAL_MET_TOOL,
  PROPOSE_ARTIFACT_TOOL,
  PROPOSE_ARTIFACT_REVISION_TOOL,
]);

/**
 * Approval for any tool the model calls in chat (roadmap C-12). `propose_memory` needs
 * no tool card: it only writes a `proposed` row with no effect until the owner accepts
 * the memory proposal card, which is its approval. `record_run_notes` (012) only writes
 * the current run's notes, and is offered only in scheduled runs. Both are matched by
 * exact name and only when no MCP policy claims that name; every other tool goes through
 * `approvalFor`, so a tool without a policy stays denied.
 */
export function chatApprovalFor(
  toolName: string,
  policy: PolicyTool | undefined,
  schedule?: { pre: SchedulePreapproval | undefined; reviewed: boolean },
): ToolApprovalStatus {
  if (CARDLESS_TOOLS.has(toolName) && !policy) return "not-applicable";
  if (schedule)
    return scheduleApprovalFor(policy, schedule.pre, schedule.reviewed);
  return approvalFor(policy);
}

/** What the approval card shows besides the arguments (FR-022). */
export type ApprovalDescriptor = {
  personaId: string;
  personaName: string;
  toolName: string;
  toolSourceName: string;
  kind: ToolKind;
  /** 027: see `ApprovalDescriptor` in lib/chat/types.ts (display only). */
  grantOffer?: { allowance: number } | null;
  earlyReason?: "copied_passage" | "too_long" | "allowance_used";
  /** 027: set on a call a session grant approved (research R8). */
  decidedBy?: "session";
};

export function slugifySource(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return slug || "source";
}

/**
 * The name the model sees: `{sourceSlug}__{toolName}`, limited to the characters and
 * length that OpenAI-compatible providers accept (`^[a-zA-Z0-9_-]{1,64}$`).
 */
export function namespacedToolName(
  sourceSlug: string,
  toolName: string,
): string {
  const safe = toolName.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${sourceSlug}__${safe}`.slice(0, 64);
}

/** Assigns unique slugs to sources that share a name ("notes", "notes_2", …). */
export function uniqueSlugs(
  sources: { id: string; name: string }[],
): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const s of sources) {
    const base = slugifySource(s.name);
    let slug = base;
    for (let i = 2; used.has(slug); i++) slug = `${base}_${i}`;
    used.add(slug);
    out.set(s.id, slug);
  }
  return out;
}

/** 022 Q4: the most text an automatic room call's arguments may carry. */
export const ROOM_ARG_CHARS = 200;

/** The most values (strings, numbers, objects, arrays…) an automatic call's input may hold. */
export const ROOM_ARG_VALUES = 1000;

/**
 * Whether a call's arguments are short enough to run without a card in a room (022 FR-007,
 * research R6): the longest text value and all of them together are within `limit`. Keys
 * count too, so a free-form object can't carry text in its keys; numbers and booleans count
 * by their text; null counts nothing. Longer gets a card, never trimmed.
 *
 * It walks the input without recursion and stops at the first sign of too much, so a very
 * deep or very wide input gets a card instead of throwing (the owner's #93 review). More
 * than `ROOM_ARG_VALUES` values of any kind, null included, is too much.
 */
export function argumentsWithinLimit(
  input: unknown,
  limit: number = ROOM_ARG_CHARS,
): boolean {
  let total = 0;
  let values = 0;
  const stack: unknown[] = [input];
  const count = (text: string) => {
    total += text.length;
    return text.length <= limit && total <= limit;
  };
  while (stack.length) {
    const v = stack.pop();
    if (++values > ROOM_ARG_VALUES) return false;
    if (v === null || v === undefined) continue;
    if (typeof v === "string") {
      if (!count(v)) return false;
    } else if (
      typeof v === "number" ||
      typeof v === "boolean" ||
      typeof v === "bigint"
    ) {
      if (!count(String(v))) return false;
    } else if (Array.isArray(v)) {
      for (const x of v) stack.push(x);
    } else if (typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (!count(k)) return false;
        stack.push(x);
      }
    }
  }
  return true;
}

/** 022 Q1: at most 8 automatic calls a round, and 4 a reply. */
export const ROOM_ROUND_CAP = 8;
export const ROOM_REPLY_CAP = 4;
/**
 * 022 research R7: past this far into a turn's request, a call gets a card, so automatic
 * calls can't carry a reply into the turn's time limit (280 s, #83). A resumed reply is a new
 * request, with its own clock.
 */
export const ROOM_TIME_GUARD_MS = 180_000;

/**
 * Where a room turn's calls are made (022 research R3). Built in `runRoomTurn` from the round
 * row only, never from the request.
 */
export type RoomContext = {
  roomId: string;
  roundId: string;
  /** The reply the calls belong to; a resumed reply keeps it, and its count. */
  messageId: string;
  /** The round and turn may use the room's pre-approval (`coveredTurn`). */
  covered: boolean;
  /** When this turn's request started (ms), for the time guard. */
  startedAt: number;
  /**
   * 027 research R3: the room run this turn belongs to, read from the round row, never the
   * request. A run's turns use the run's session; others use the room's own session.
   */
  runId?: string | null;
};

/**
 * The approval decision for a call in a room (022 contract "The decision"). Approved without
 * a card only when the gate is on, the turn is covered, the tool is an exposed read tool, its
 * arguments are short, the request is under the time guard, and `reserve` (the server, under
 * the round's lock: switch, entry, tool and server unchanged, round running, caps) has
 * recorded the call as approved. Anything else is exactly `approvalFor`: a card, or denied. A
 * check that throws gives a card, never approval.
 */
export async function roomApprovalFor(
  t: PolicyTool | undefined,
  ctx: RoomContext | undefined,
  call: { input: unknown; now: number },
  reviewed: boolean,
  reserve: () => Promise<boolean>,
): Promise<ToolApprovalStatus> {
  if (!reviewed || !ctx?.covered || !t || t.kind !== "read" || !isExposed(t))
    return approvalFor(t);
  try {
    if (!argumentsWithinLimit(call.input)) return approvalFor(t);
    if (call.now - ctx.startedAt > ROOM_TIME_GUARD_MS) return approvalFor(t);
    if (!(await reserve())) return approvalFor(t);
  } catch {
    return approvalFor(t);
  }
  return { type: "approved", reason: ROOM_PREAPPROVAL_REASON };
}

/**
 * 027 T020 (contract "The decision"): a call under the owner's session grant runs without a
 * card only when the gate is on, the tool is an exposed read tool set to "Needs approval",
 * its arguments are within 022's limit, and the server reserved the call under the grant's
 * lock (`reserveGrantedCall`). A replayed reservation (the same call id and arguments, already
 * recorded) is approved too: its row is answered from what ran, or claimed once, never sent
 * twice. Anything else, or a check that throws, is exactly `approvalFor`: a card.
 */
export async function sessionApprovalFor(
  t: PolicyTool | undefined,
  call: { input: unknown },
  reviewed: boolean,
  reserve: () => Promise<string>,
): Promise<ToolApprovalStatus> {
  if (
    !reviewed ||
    !t ||
    t.kind !== "read" ||
    t.permission !== "approval" ||
    !isExposed(t)
  )
    return approvalFor(t);
  try {
    if (!argumentsWithinLimit(call.input)) return approvalFor(t);
    const r = await reserve();
    if (r !== "reserved" && r !== "replayed") return approvalFor(t);
  } catch {
    return approvalFor(t);
  }
  return { type: "approved", reason: SESSION_GRANT_REASON };
}

import "server-only";
import { generateId, validateUIMessages } from "ai";
import { z } from "zod";
import {
  dataSchemas,
  metadataSchema,
  type PersonaUIMessage,
} from "@/lib/chat/types";
import { splitHeaders } from "@/lib/chat/uptake-header";
import { listMessages, upsertMessage } from "../repos/conversations";
import { getPersona, listPersonas } from "../repos/personas";
import {
  claimSlot,
  getRoomConversation,
  getRoomRow,
  getRoundRow,
  listMembers,
  listRoundRows,
  touchRound,
} from "../repos/rooms";
import {
  runPersonaTurn,
  type ChatDeps,
  type PersonaTurnResult,
} from "../chat/turn-core";
import {
  chargeReply,
  recordApprovals,
  resolveTurnModel,
  turnError,
  type TurnError,
} from "../chat/turn-prep";
import { roomsEnabled } from "./service";
import {
  buildRoomView,
  UNCOVERED_REQUEST,
  type RoomViewRow,
} from "./history-view";
import { endOverdueRound } from "./overdue";
import { coveredTurn } from "./preapproval-rules";
import { completeRoundIfDone, isFinished, slotMessages } from "./rounds";
import { slotReady } from "./speakers";
import { createGoalMetTool } from "./runs/goal-tool";
import {
  sequenceRoundIds,
  validateCorrections,
  validateUptake,
} from "./uptake";

/**
 * One speaker's turn in a room round (002 FR-005–FR-013; research R4, R5; threat rows
 * RM3, RM4, RM5). The server decides everything from the stored round:
 * - the speaker and turn must be one of the round's slots, and its turn must be ready
 *   (in turn and discuss: every earlier speaker has finished, including any pending
 *   approval; independent: after the facilitator's opening);
 * - each slot runs once (a conditional claim), or resumes after its own approvals,
 *   verified exactly as in direct chat;
 * - the member sees only its view of the room (`history-view.ts`), never client input;
 * - the reply is a normal persona turn: its own knowledge, tools, cards and citations.
 */
const inputSchema = z.object({
  roomId: z.string().min(1),
  roundId: z.string().min(1),
  personaId: z.string().min(1),
  turn: z.enum(["open", "reply", "close"]),
  approvals: z
    .array(
      z
        .object({
          approvalId: z.string().min(1).max(200),
          approved: z.boolean(),
          reason: z.string().max(500).optional(),
          /** 027: allow this read tool for the rest of the session; only with an approval. */
          grant: z.boolean().optional(),
        })
        .refine((a) => !(a.grant && !a.approved), {
          message: "A grant needs an approval",
        }),
    )
    .min(1)
    .max(10)
    .optional(),
});

export type RoomTurnInput = z.infer<typeof inputSchema>;

export async function runRoomTurn(
  deps: ChatDeps,
  body: unknown,
  /** `runTurn`: the 003 engine's own call (server only); a run's turns are its alone. */
  opts: { signal: AbortSignal; runTurn?: boolean; goalTool?: boolean },
): Promise<PersonaTurnResult | TurnError> {
  const { db, ownerId } = deps;
  // 022 research R7: the time guard counts from this request's start.
  const startedAt = Date.now();
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return turnError(400, "invalid_input", "Invalid turn");
  const input = parsed.data;
  if (!(await roomsEnabled(db, ownerId))) return turnError(404, "not_found");
  if (!opts.runTurn) await endOverdueRound(db, ownerId, input.roomId);
  const room = await getRoomRow(db, ownerId, input.roomId);
  const round =
    room && (await getRoundRow(db, ownerId, input.roomId, input.roundId));
  const conversation =
    room && (await getRoomConversation(db, ownerId, input.roomId));
  if (!room || !round || !conversation) return turnError(404, "not_found");
  if (round.status !== "running")
    return turnError(409, "round_not_running", "This round has ended");
  if (round.runId && !opts.runTurn)
    return turnError(
      409,
      "run_turn",
      "This round belongs to the room's run; its turns run on their own",
    );
  const k = round.speakers.findIndex(
    (s) => s.personaId === input.personaId && s.turn === input.turn,
  );
  if (k < 0)
    return turnError(400, "invalid_input", "Not a speaker in this round");
  const persona = await getPersona(db, ownerId, input.personaId);
  if (!persona)
    return turnError(400, "invalid_input", "This persona has left the room");

  const rows = await listMessages(db, ownerId, conversation.id);
  const slots = slotMessages(round, rows);
  const own = slots[k];

  // The model and the reply allowance, before the slot is claimed or the model called.
  const resolved = await resolveTurnModel(deps, persona);

  let resumingMessage: PersonaUIMessage | undefined;
  if (input.approvals) {
    if (!resolved.ok) return resolved;
    if (!own)
      return turnError(409, "conflict", "Nothing is waiting for approval");
    const limited = await chargeReply(db, ownerId, "chat_reply");
    if (limited) return limited;
    const [last] = await validateUIMessages<PersonaUIMessage>({
      messages: [
        {
          id: own.id,
          role: own.role,
          parts: own.parts,
          ...(own.metadata ? { metadata: own.metadata } : {}),
        },
      ],
      dataSchemas,
      metadataSchema,
    });
    if (!(await touchRound(db, ownerId, round.id)))
      return turnError(409, "round_not_running", "This round has ended");
    const recorded = await recordApprovals(db, ownerId, {
      conversationId: conversation.id,
      personaId: persona.id,
      last,
      approvals: input.approvals,
      // 027: the room's own session, or the run's; from the round row, never the request.
      grants: { roomRunId: round.runId ?? null },
    });
    if (!recorded.ok) return recorded;
    resumingMessage = recorded.updated;
  } else {
    if (own || round.claimed.includes(String(k)))
      return turnError(409, "turn_already_taken", "This turn has started");
    const sequential = round.kind === "discuss" || round.style === "in_turn";
    if (
      !slotReady({
        sequential,
        slots: round.speakers,
        k,
        // A run takes its turns one at a time, so a slot it claimed with no stored reply
        // is an attempt a restart cut off (#202): it counts as finished (failed) and
        // doesn't hold up the rest of the round.
        finished: slots.map(
          (m, j) =>
            isFinished(m) ||
            (!!opts.runTurn && !m && round.claimed.includes(String(j))),
        ),
      })
    )
      return turnError(409, "not_your_turn", "Wait for the earlier speakers");
    const refused = !resolved.ok
      ? resolved
      : await chargeReply(db, ownerId, "chat_reply");
    if (refused) {
      // Nothing retries a refused turn, so in an owner's round it ends the slot as
      // failed; otherwise the round could never complete and the room stays locked
      // until Stop (#15). A run handles its own refusals.
      if (!opts.runTurn)
        await endRefusedSlot(deps, {
          roundId: round.id,
          roomId: room.id,
          conversationId: conversation.id,
          slot: k,
          personaId: persona.id,
          turn: input.turn,
        });
      return refused;
    }
    if (!(await claimSlot(db, ownerId, round.id, String(k))))
      return turnError(409, "turn_already_taken", "This turn has started");
  }
  if (!resolved.ok) return resolved;

  // The member's view of the room, built from stored messages only.
  const members =
    (await listMembers(db, ownerId, [room.id])).get(room.id) ?? [];
  const names = new Map(
    (await listPersonas(db, ownerId)).map((p) => [p.id, p.name]),
  );
  const viewRows: RoomViewRow[] = rows.map((r) => {
    const m =
      resumingMessage && r.id === resumingMessage.id ? resumingMessage : null;
    return {
      id: r.id,
      role: r.role === "user" ? "user" : "assistant",
      authorPersonaId: r.authorPersonaId,
      parts: (m?.parts ?? r.parts) as PersonaUIMessage["parts"],
      ...(m?.metadata || r.metadata
        ? {
            metadata: (m?.metadata ??
              r.metadata) as PersonaUIMessage["metadata"],
          }
        : {}),
      roomRoundId: r.metadata?.roomRoundId,
      roomTurn: r.metadata?.roomTurn,
    };
  });
  const view = buildRoomView({
    rows: viewRows,
    speakerId: persona.id,
    round: {
      id: round.id,
      style: round.style,
      kind: round.kind,
      uptake: round.uptake,
    },
    turn: input.turn,
    roomName: room.name,
    memberIds: members.map((m) => m.personaId),
    names,
    ...(resumingMessage ? { resumingMessageId: resumingMessage.id } : {}),
    ...(round.uptake
      ? {
          sequence: sequenceRoundIds(
            await listRoundRows(db, ownerId, room.id),
            round.id,
          ),
        }
      : {}),
  });

  // A resumed reply keeps its id, so its earlier automatic calls still count (research R3).
  const assistantId = resumingMessage?.id ?? generateId();
  const result = await runPersonaTurn(deps, {
    persona,
    conversation,
    model: resolved.model,
    modelId: resolved.modelId,
    history: resumingMessage ? [resumingMessage] : [],
    assistantId,
    resuming: !!resumingMessage,
    question: view.question,
    originMessageId: round.ownerMessageId,
    signal: opts.signal,
    modelHistory: view.messages,
    describeStop: true,
    // 022 FR-003, FR-015: decided from the round as stored when it started, never the
    // request. A run's turns are never covered.
    roomContext: {
      roomId: room.id,
      roundId: round.id,
      messageId: assistantId,
      covered: !opts.runTurn && coveredTurn(round, input.turn),
      startedAt,
      runId: round.runId ?? null,
    },
    sessionGrants: { roomRunId: round.runId ?? null },
    ...(view.due ? { whenUncovered: UNCOVERED_REQUEST } : {}),
    extraMetadata: {
      roomRoundId: round.id,
      roomTurn: input.turn,
      ...(view.shown.length ? { restatementsShown: view.shown } : {}),
    },
    ...(round.uptake
      ? {
          splitHeader: splitHeaders,
          checkUptake: (header, reply) => {
            const taken = validateUptake(header, {
              due: view.due,
              speakerId: persona.id,
              turns: view.turns,
              ...reply,
            });
            const corrected = validateCorrections(header, {
              speakerId: persona.id,
              shown: view.shown,
              uptakes: view.uptakes,
              prose: reply.prose,
            });
            return {
              ...taken,
              corrections: corrected.corrections,
              unread: corrected.unread,
              notes: [...taken.notes, ...corrected.notes],
            };
          },
        }
      : {}),
    // 003: only the engine's facilitator closing turn is offered the goal-met signal.
    ...(opts.runTurn && opts.goalTool && round.runId && input.turn === "close"
      ? { extraTools: createGoalMetTool() }
      : {}),
  });
  // Once the reply is saved, the round may be complete.
  const done = result.done.then(() =>
    completeRoundIfDone(db, ownerId, room.id, round.id),
  );
  return { ...result, done };
}

/**
 * Claims a slot whose turn was refused before it started (the reply limit, or no model)
 * and saves an empty failed reply for it, then completes the round if that was the last
 * turn. The reply has no text, so no member reads the refusal as the speaker's words;
 * the page shows the reason from the refused request, and "Response failed." on reload.
 */
async function endRefusedSlot(
  deps: ChatDeps,
  input: {
    roundId: string;
    roomId: string;
    conversationId: string;
    slot: number;
    personaId: string;
    turn: "open" | "reply" | "close";
  },
) {
  const { db, ownerId } = deps;
  if (!(await claimSlot(db, ownerId, input.roundId, String(input.slot))))
    return;
  await upsertMessage(db, ownerId, input.conversationId, {
    id: generateId(),
    role: "assistant",
    parts: [{ type: "text", text: "" }],
    metadata: {
      grounded: false,
      invalidMarkers: [],
      model: "",
      status: "failed",
      createdAt: new Date().toISOString(),
      roomRoundId: input.roundId,
      roomTurn: input.turn,
    },
    authorPersonaId: input.personaId,
  });
  await completeRoundIfDone(db, ownerId, input.roomId, input.roundId);
}

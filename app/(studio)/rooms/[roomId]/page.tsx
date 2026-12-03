import { notFound } from "next/navigation";
import { RoomView } from "@/components/rooms/room-view";
import { getDb } from "@/lib/server/db/client";
import { getOwner } from "@/lib/server/require-owner";
import { getRoom } from "@/lib/server/rooms/service";
import { listOutcomes } from "@/lib/server/rooms/outcomes";
import { listRunRounds, listRuns } from "@/lib/server/rooms/runs/service";
import {
  getRoomReadPreapproval,
  roomPreapprovedCalls,
} from "@/lib/server/rooms/preapproval";
import type { PersonaUIMessage } from "@/lib/chat/types";

/**
 * A room (002). Loaded on the server so its URL reopens the full history; the room is the
 * owner's only (C-03) and hidden while Rooms is off (FR-004).
 */
export default async function RoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const owner = await getOwner();
  if (!owner) notFound();
  const db = await getDb();
  const r = await getRoom(db, owner.ownerId, { roomId });
  if (!r.ok) notFound();
  const room = r.data;
  const outcomes = await listOutcomes(db, owner.ownerId, room.id);
  const runs = await listRuns(db, owner.ownerId, { roomId: room.id });
  const runRounds = await listRunRounds(db, owner.ownerId, room.id);
  // 022: the room's tool permissions, and the calls that ran without a card.
  const toolPermissions = await getRoomReadPreapproval(db, owner.ownerId, {
    roomId: room.id,
  });
  const preapproved = await roomPreapprovedCalls(db, owner.ownerId, room.id);
  const history = room.messages.map((m): PersonaUIMessage => ({
    id: m.id,
    role: m.role,
    parts: m.parts as PersonaUIMessage["parts"],
    metadata: m.metadata ?? {
      grounded: false,
      invalidMarkers: [],
      model: "",
      status: "complete",
      createdAt: m.createdAt,
    },
  }));
  return (
    <RoomView
      key={room.id}
      room={{
        id: room.id,
        name: room.name,
        roundStyle: room.roundStyle,
        facilitatorPersonaId: room.facilitatorPersonaId,
        members: room.members.map((m) => ({
          personaId: m.personaId,
          name: m.name,
        })),
        activeRound: room.activeRound,
        discussSuggested: room.discussSuggested,
        uptake: room.uptake,
        uptakeSwitch: room.uptakeSwitch,
        uptakeStates: room.uptakeStates,
        history,
        outcomes,
        run: runs.ok ? (runs.data.runs[0] ?? null) : null,
        runs: runs.ok ? runs.data.runs : [],
        runRounds,
        toolPermissions: toolPermissions.ok ? toolPermissions.data : null,
        preapprovedByRound: preapproved.byRound,
        roomDecidedCallIds: preapproved.toolCallIds,
        authors: Object.fromEntries(
          room.messages.map((m) => [m.id, m.authorPersonaId]),
        ),
      }}
    />
  );
}

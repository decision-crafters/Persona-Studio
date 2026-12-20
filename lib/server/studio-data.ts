import "server-only";
import { getDb } from "./db/client";
import { listPersonas, type PersonaRow } from "./repos/personas";
import { listSourcesForOwner } from "./repos/knowledge";
import { listConversations } from "./repos/conversations";
import { scheduledConversationIds } from "./repos/schedules";
import {
  toSourceDTO,
  withDriveLinks,
  type KnowledgeSourceDTO,
} from "./knowledge-service";
import { listDriveFilesForOwner } from "./repos/drive";
import { blobMode } from "./blob";
import type { Owner } from "./require-owner";
import { emptyMockReply, mockData } from "@/lib/mock-data";
import type { PersonaData, Room, StudioData } from "@/lib/types";
import type { Db } from "./db/client";
import {
  listLatestRoomMessages,
  listMembers,
  listRoomRows,
} from "./repos/rooms";
import { roomMessagePreview } from "@/lib/rooms/preview";
import { logError } from "./log";
import { workspaceRow } from "./settings-service";

/** Maps a persona row to the client DTO the existing UI renders. */
export function toPersonaData(
  row: PersonaRow,
  extra: {
    knowledge?: KnowledgeSourceDTO[];
    conversations?: PersonaData["conversations"];
  } = {},
): PersonaData {
  return {
    persona: {
      id: row.id,
      slug: row.slug,
      name: row.name,
      identity: row.identity,
      backstory: row.backstory,
      values: row.values,
      voiceGuide: row.voiceGuide,
      warmth: row.warmth,
      directness: row.directness,
      avatar: row.avatar,
      accent: row.accent,
      boundaries: row.boundaries,
      chatModel: row.chatModel ?? undefined,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      version: row.currentVersion,
    },
    // Tools and memory stay session-only until US3/US4. Messages load per conversation.
    knowledge: (extra.knowledge ?? []).map((k) => ({
      id: k.id,
      personaId: k.personaId,
      title: k.title,
      kind: k.kind,
      status: k.status,
      error: k.error,
      passageCount: k.passageCount,
      createdAt: k.createdAt,
      version: k.version,
      url: k.url,
      driveViewUrl: k.driveViewUrl,
    })),
    toolSources: [],
    memories: [],
    conversations: extra.conversations ?? [],
    messages: {},
    citations: [],
    toolCalls: [],
    mockReply: emptyMockReply,
    pendingUpdates: 0,
    live: true,
  };
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts.length > 1
      ? parts[0][0] + parts.at(-1)![0]
      : (parts[0] ?? "?").slice(0, 2)
  ).toUpperCase();
}

/**
 * Studio data for the signed-in owner. Personas come from Postgres (T029).
 * STUDIO_DEMO_DATA=1 (never in production) also shows the synthetic demo personas.
 */
export async function loadStudioData(owner: Owner): Promise<StudioData> {
  const db = await getDb();
  const [rows, sources, convs, runConversations, driveFiles] =
    await Promise.all([
      listPersonas(db, owner.ownerId),
      listSourcesForOwner(db, owner.ownerId),
      listConversations(db, owner.ownerId),
      scheduledConversationIds(db, owner.ownerId),
      listDriveFilesForOwner(db, owner.ownerId),
    ]);
  const demo =
    process.env.STUDIO_DEMO_DATA === "1" &&
    process.env.VERCEL_ENV !== "production";
  const features = (await workspaceRow(db, owner.ownerId))?.features ?? {
    rooms: false,
    evolution: false,
  };
  return {
    viewer: {
      name: owner.name,
      initials: initials(owner.name),
      workspace: "My studio",
      plan: "Owner",
    },
    personas: {
      ...(demo ? mockData.personas : {}),
      ...Object.fromEntries(
        rows.map((r) => [
          r.id,
          toPersonaData(r, {
            knowledge: withDriveLinks(
              sources
                .filter((s) => s.personaId === r.id && s.status !== "deleted")
                .map(toSourceDTO),
              driveFiles,
            ),
            conversations: convs
              .filter((c) => c.personaId === r.id)
              .map((c) => ({
                id: c.id,
                // Filtered to this persona above, so never a room conversation.
                personaId: r.id,
                title: c.title,
                updatedAt: c.lastMessageAt.toISOString(),
                ...(runConversations.has(c.id) ? { scheduled: true } : {}),
              })),
          }),
        ]),
      ),
    },
    rooms: demo ? mockData.rooms : await liveRooms(db, owner.ownerId, features),
    roomTurns: demo ? mockData.roomTurns : {},
    uploadMode: blobMode() === "vercel" ? "blob" : "local",
    features,
  };
}

/** 002: the owner's rooms in the studio's `Room` shape (only while Rooms is on). */
async function liveRooms(
  db: Db,
  ownerId: string,
  features: { rooms: boolean },
): Promise<Room[]> {
  if (!features.rooms) return [];
  const rows = await listRoomRows(db, ownerId);
  const ids = rows.map((r) => r.id);
  const members = await listMembers(db, ownerId, ids);
  let latest = new Map<string, unknown[]>();
  try {
    latest = await listLatestRoomMessages(db, ownerId, ids);
  } catch (error) {
    logError("rooms.preview", error);
  }
  return rows.map((r) => {
    const m = members.get(r.id) ?? [];
    const hasMessage = latest.has(r.id);
    const preview = roomMessagePreview(latest.get(r.id));
    return {
      id: r.id,
      name: r.name,
      description: m.map((x) => x.name).join(", "),
      members: m.map((x) => x.personaId),
      time: r.lastActivityAt.toISOString(),
      mode: r.roundStyle === "in_turn" ? "In turn" : "Independent",
      ...(hasMessage
        ? { lastMessage: preview || "No text in the last message." }
        : {}),
    };
  });
}

import "server-only";
import { getDb } from "./db/client";
import { listPersonas, type PersonaRow } from "./repos/personas";
import type { Owner } from "./require-owner";
import { emptyMockReply, mockData } from "@/lib/mock-data";
import type { PersonaData, StudioData } from "@/lib/types";

/** Maps a persona row to the client DTO the existing UI renders. */
export function toPersonaData(row: PersonaRow): PersonaData {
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
    // Not wired yet (US1–US4): knowledge, tools, memory, conversations and messages stay
    // session-only in the client store until their tasks replace them.
    knowledge: [],
    toolSources: [],
    memories: [],
    conversations: [],
    messages: {},
    citations: [],
    toolCalls: [],
    mockReply: emptyMockReply,
    pendingUpdates: 0,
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
  const rows = await listPersonas(await getDb(), owner.ownerId);
  const demo =
    process.env.STUDIO_DEMO_DATA === "1" &&
    process.env.VERCEL_ENV !== "production";
  return {
    viewer: {
      name: owner.name,
      initials: initials(owner.name),
      workspace: "My studio",
      plan: "Owner",
    },
    personas: {
      ...(demo ? mockData.personas : {}),
      ...Object.fromEntries(rows.map((r) => [r.id, toPersonaData(r)])),
    },
    rooms: demo ? mockData.rooms : [],
    roomTurns: demo ? mockData.roomTurns : {},
  };
}

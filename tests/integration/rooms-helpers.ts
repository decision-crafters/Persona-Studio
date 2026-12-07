import { randomUUID } from "node:crypto";
import {
  createUIMessageStreamResponse,
  simulateReadableStream,
  type LanguageModel,
} from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { expect } from "vitest";
import { eq } from "drizzle-orm";
import { rooms } from "@/lib/server/db/schema";
import { getDb, type Db } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import { setRoomsEnabled } from "@/lib/server/settings-service";
import { createRoom } from "@/lib/server/rooms/service";
import { startRound } from "@/lib/server/rooms/rounds";
import { runRoomTurn } from "@/lib/server/rooms/turn";
import type { TurnKind } from "@/lib/server/rooms/speakers";
import { seedUser } from "./helpers";

/** 002 test helpers: a room of personas and a model scripted per persona. */
export type Chunk = Record<string, unknown> & { type: string };

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

export type ModelCall = { persona: string; system: string; prompt: string };

/**
 * A model that answers "<Name> says: <reply>" for the persona its instructions name, and
 * records every call (system and the rest of the prompt) so tests can check what each
 * member saw. `reply(name, prompt)` can script a different answer.
 */
export function roomModel(
  names: string[],
  reply: (name: string, prompt: string) => string = (name) =>
    `${name} answers.`,
) {
  const calls: ModelCall[] = [];
  const model = new MockLanguageModelV4({
    provider: "mock",
    modelId: "room-script",
    doStream: async (options) => {
      const prompt = options.prompt as { role: string; content: unknown }[];
      const system = prompt
        .filter((m) => m.role === "system")
        .map((m) => String(m.content))
        .join("\n");
      const rest = JSON.stringify(prompt.filter((m) => m.role !== "system"));
      const persona =
        names.find((n) => system.includes(`You are ${n}`)) ??
        names.find((n) => system.includes(n)) ??
        "?";
      calls.push({ persona, system, prompt: rest });
      const text = reply(persona, rest);
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            { type: "text-delta" as const, id: "t", delta: text },
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              usage,
              finishReason: { unified: "stop" as const, raw: "stop" },
            },
          ],
        }),
      };
    },
  });
  return { model, calls };
}

export async function setupRoom(
  names: string[],
  opts: { db?: Db; ownerId?: string } = {},
) {
  const db = opts.db ?? (await getDb());
  const ownerId = opts.ownerId ?? (await seedUser());
  expect((await setRoomsEnabled(db, ownerId, { enabled: true })).ok).toBe(true);
  const personas: Record<string, string> = {};
  for (const name of names)
    personas[name] = (await createPersona(db, ownerId, { name })).id;
  const r = await createRoom(db, ownerId, {
    name: "Test room",
    personaIds: names.map((n) => personas[n]),
  });
  if (!r.ok) throw new Error(r.error.message);
  // New rooms have uptake on (021 T030). These tests describe rooms as they were, so it is
  // off unless the whole suite is run the other way: ROOM_TEST_UPTAKE=on.
  await db
    .update(rooms)
    .set({ uptake: process.env.ROOM_TEST_UPTAKE === "on" })
    .where(eq(rooms.id, r.data.roomId));
  return { db, ownerId, roomId: r.data.roomId, personas };
}

export async function chunksOfStream(
  result: Awaited<ReturnType<typeof runRoomTurn>>,
): Promise<Chunk[]> {
  if (!result.ok) throw new Error(`${result.code}: ${result.message ?? ""}`);
  const text = await createUIMessageStreamResponse({
    stream: result.stream,
  }).text();
  await result.done;
  return text
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);
}

export const textOfChunks = (cs: Chunk[]) =>
  cs
    .filter((c) => c.type === "text-delta")
    .map((c) => String(c.delta))
    .join("");

export function roomCtx(
  db: Db,
  ownerId: string,
  roomId: string,
  model: LanguageModel,
) {
  const deps = { db, ownerId, model, embed: async () => null };
  return {
    start: (input: {
      text?: string;
      kind?: "message" | "discuss";
      addressed?: string[];
    }) =>
      startRound(db, ownerId, {
        roomId,
        kind: input.kind ?? "message",
        ...(input.kind === "discuss"
          ? {}
          : {
              message: { id: `u-${randomUUID()}`, text: input.text ?? "Hi" },
            }),
        ...(input.addressed ? { addressed: input.addressed } : {}),
      }),
    turn: (
      roundId: string,
      personaId: string,
      turn: TurnKind = "reply",
      approvals?: { approvalId: string; approved: boolean; grant?: boolean }[],
    ) =>
      runRoomTurn(
        deps,
        {
          roomId,
          roundId,
          personaId,
          turn,
          ...(approvals ? { approvals } : {}),
        },
        { signal: new AbortController().signal },
      ),
  };
}

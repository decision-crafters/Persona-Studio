import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq } from "drizzle-orm";
import { toolCalls } from "@/lib/server/db/schema";
import {
  listRoomToolRows,
  replaceRoomPreapproval,
} from "@/lib/server/repos/room-preapprovals";
import { eligibleForRoom } from "@/lib/server/rooms/preapproval-rules";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { setupRoom, type Chunk } from "./rooms-helpers";

/**
 * 022 PR2 test helpers: a room whose members hold the fake server's `lookup_note` (read,
 * "Needs approval"), the owner's confirmed list, and a model that makes a set number of
 * lookups per member before answering.
 */
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

type Prompt = { role: string; content: unknown }[];

/** Lookup results (and declined or failed ones) already in this reply's prompt. */
const lookupsSoFar = (prompt: Prompt) =>
  prompt
    .filter((m) => m.role === "tool" && Array.isArray(m.content))
    .flatMap((m) => m.content as { type: string; toolName?: string }[])
    .filter(
      (c) =>
        c.type === "tool-result" && /__lookup_note$/.test(c.toolName ?? ""),
    ).length;

/**
 * A model that, for each persona named in `plan`, calls `lookup_note` one call per step
 * until it has made `plan[name]` calls in this reply, then answers. `args(name, i)` sets
 * the i-th call's input.
 */
export function lookupModel(
  plan: Record<string, number>,
  args: (name: string, i: number) => Record<string, unknown> = (_, i) => ({
    title: `Note ${i}`,
  }),
) {
  const names = Object.keys(plan);
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "lookup-script",
    doStream: async (options) => {
      const prompt = options.prompt as Prompt;
      const system = prompt
        .filter((m) => m.role === "system")
        .map((m) => String(m.content))
        .join("\n");
      const name = names.find((n) => system.includes(`You are ${n}`)) ?? "?";
      const tools = (options.tools ?? []) as { name: string }[];
      const lookup = tools.find((t) => /__lookup_note$/.test(t.name));
      const done = lookupsSoFar(prompt);
      if (lookup && done < (plan[name] ?? 0))
        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: "tool-call" as const,
                toolCallId: `call-${crypto.randomUUID()}`,
                toolName: lookup.name,
                input: JSON.stringify(args(name, done)),
              },
              {
                type: "finish" as const,
                usage,
                finishReason: {
                  unified: "tool-calls" as const,
                  raw: "tool_calls",
                },
              },
            ],
          }),
        };
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            { type: "text-delta" as const, id: "t", delta: `${name} answers.` },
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
}

/** A room of `names`, each holding `lookup_note` set to "Needs approval"; `notes` seeds the server. */
export async function setupLookupRoom(
  names: string[],
  opts: { notes?: Record<string, string> } = {},
) {
  const ctx = await setupRoom(names);
  const fake = await startFakeMcpServer({
    requireAuth: "Bearer room-test",
    ...(opts.notes ? { notes: opts.notes } : {}),
  });
  const toolIds: Record<string, string> = {};
  for (const name of names) {
    const added = await addToolSource(ctx.db, ctx.ownerId, {
      personaId: ctx.personas[name],
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer room-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(ctx.db, ctx.ownerId, { id: added.data.id });
    const [source] = await listToolSourcesWithTools(
      ctx.db,
      ctx.ownerId,
      ctx.personas[name],
    );
    const lookup = source.tools.find((t) => t.name === "lookup_note")!;
    const set = await setToolPermission(ctx.db, ctx.ownerId, {
      toolId: lookup.id,
      permission: "approval",
    });
    if (!set.ok) throw new Error(set.error.message);
    toolIds[name] = lookup.id;
  }
  /** Confirms the room's list: every eligible tool, or only those of `only`. */
  const confirm = async (only?: string[]) => {
    const rows = (
      await listRoomToolRows(ctx.db, ctx.ownerId, ctx.roomId)
    ).filter(eligibleForRoom);
    const keep = only?.map((n) => ctx.personas[n]);
    await replaceRoomPreapproval(
      ctx.db,
      ctx.ownerId,
      ctx.roomId,
      rows
        .filter((r) => !keep || keep.includes(r.personaId))
        .map((r) => ({
          personaId: r.personaId,
          toolId: r.toolId,
          fingerprint: r.fingerprint!,
          serverUrl: r.serverUrl,
        })),
    );
  };
  const lookups = () =>
    fake.calls.filter((c) => c.name === "lookup_note").length;
  /** The round's `tool_calls` rows the room decided. */
  const roomRows = (roundId: string) =>
    ctx.db
      .select()
      .from(toolCalls)
      .where(
        and(
          eq(toolCalls.ownerId, ctx.ownerId),
          eq(toolCalls.roomRoundId, roundId),
          eq(toolCalls.decidedBy, "room"),
        ),
      );
  return { ...ctx, fake, toolIds, confirm, lookups, roomRows };
}

export const cardsOf = (cs: Chunk[]) =>
  cs.filter(
    (c) => c.type === "tool-approval-request" && !c.isAutomatic,
  ) as (Chunk & { approvalId: string; toolCallId: string })[];

export const automaticOf = (cs: Chunk[]) =>
  cs.filter((c) => c.type === "tool-approval-request" && c.isAutomatic);

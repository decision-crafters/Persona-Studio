import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq } from "drizzle-orm";
import { messages, rooms } from "@/lib/server/db/schema";
import type { MessageMetadataJson } from "@/lib/server/db/schema";
import { turnId } from "@/lib/server/rooms/uptake";
import type { setupRoom } from "./rooms-helpers";

/** 021 test helpers: a model scripted step by step, and rooms with uptake on. */
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

export type Step =
  | string
  | { text?: string; call: "lookup" | "memory" }
  | { text: string; fail: true };

/** Answers the calls in order with `steps`; a `call` step calls the approval
 * tool `lookup_note`, or the built-in memory proposal, which runs without an approval. */
export function stepModel(steps: Step[]) {
  const prompts: string[] = [];
  let i = 0;
  const model = new MockLanguageModelV4({
    provider: "mock",
    modelId: "steps",
    doStream: async (options) => {
      const step = steps[i++] ?? "(no step left)";
      prompts.push(
        JSON.stringify(options.prompt.filter((m) => m.role !== "system")),
      );
      const text = typeof step === "string" ? step : (step.text ?? "");
      const tool = options.tools?.find((t) =>
        typeof step !== "string" && "call" in step && step.call === "memory"
          ? t.name === "propose_memory"
          : t.name.endsWith("lookup_note"),
      );
      const calls = typeof step !== "string" && "call" in step;
      const fails = typeof step !== "string" && "fail" in step;
      if (calls && !tool) throw new Error("the scripted tool is missing");
      return {
        stream: simulateReadableStream({
          chunks: [
            ...(text
              ? [
                  { type: "text-start" as const, id: "t" },
                  { type: "text-delta" as const, id: "t", delta: text },
                  ...(fails ? [] : [{ type: "text-end" as const, id: "t" }]),
                ]
              : []),
            ...(fails
              ? [{ type: "error" as const, error: new Error("scripted") }]
              : []),
            ...(calls
              ? [
                  {
                    type: "tool-call" as const,
                    toolCallId: `call-${crypto.randomUUID()}`,
                    toolName: tool!.name,
                    input: JSON.stringify(
                      tool!.name === "propose_memory"
                        ? { text: "Likes lamps." }
                        : { topic: "lamp" },
                    ),
                  },
                ]
              : []),
            {
              type: "finish" as const,
              usage,
              finishReason: calls
                ? { unified: "tool-calls" as const, raw: "tool_calls" }
                : { unified: "stop" as const, raw: "stop" },
            },
          ],
        }),
      };
    },
  });
  return { model, prompts };
}

type Ctx = Awaited<ReturnType<typeof setupRoom>>;

/** Straight to the column: the setting is refused until it is ready (D6). */
export const setUptake = (ctx: Ctx, on: boolean) =>
  ctx.db.update(rooms).set({ uptake: on }).where(eq(rooms.id, ctx.roomId));

export async function savedReply(ctx: Ctx, roundId: string, name: string) {
  const row = (
    await ctx.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.ownerId, ctx.ownerId),
          eq(messages.authorPersonaId, ctx.personas[name]),
        ),
      )
  ).find((m) => m.metadata?.roomRoundId === roundId);
  if (!row) throw new Error("no saved reply");
  const texts = (row.parts as { type: string; text?: string }[])
    .filter((p) => p.type === "text")
    .map((p) => p.text ?? "");
  return {
    id: row.id,
    texts,
    text: texts.join("\n"),
    meta: row.metadata as MessageMetadataJson,
    cited: (row.parts as { type: string; data?: { n?: string } }[])
      .filter((p) => p.type === "data-citation")
      .map((p) => p.data?.n),
  };
}

export const header = (
  messageId = "some-message",
  o: { quote?: string; move?: string; restatement?: string } = {},
) =>
  `responds_to: ${turnId(messageId)} "${o.quote ?? "the lamp was relit"}"\n` +
  `move: ${o.move ?? "challenge"}\n` +
  `restatement: ${o.restatement ?? "Keeper dates the lamp."}`;

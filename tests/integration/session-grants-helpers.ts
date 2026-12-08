import { randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { sessionReadGrants, toolCalls } from "@/lib/server/db/schema";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { createPersona } from "@/lib/server/repos/personas";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedUser } from "./helpers";
import type { Chunk } from "./rooms-helpers";
import { cardsOf, automaticOf, lookupModel } from "./rooms-preapproval-helpers";

/**
 * 027 PR2a test helpers: direct chats with personas holding the fake server's `lookup_note`
 * (read, "Needs approval") and `create_note` (write, "Needs approval"), driven through the
 * chat route with 022's lookup model.
 */
export { cardsOf, automaticOf, lookupModel };

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/**
 * Like 022's `lookupModel`, but counts only this turn's lookups (after the owner's last
 * message), so a chat that already holds earlier results still makes `n` new calls.
 */
export function turnLookupModel(n: number) {
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "turn-lookups",
    doStream: async (options) => {
      const prompt = options.prompt as { role: string; content: unknown }[];
      const lastUser = prompt.findLastIndex((m) => m.role === "user");
      const done = prompt
        .slice(lastUser + 1)
        .filter((m) => m.role === "tool" && Array.isArray(m.content))
        .flatMap((m) => m.content as { type: string; toolName?: string }[])
        .filter(
          (c) =>
            c.type === "tool-result" && /__lookup_note$/.test(c.toolName ?? ""),
        ).length;
      const lookup = ((options.tools ?? []) as { name: string }[]).find((t) =>
        /__lookup_note$/.test(t.name),
      );
      if (lookup && done < n)
        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: "tool-call" as const,
                toolCallId: `call-${randomUUID()}`,
                toolName: lookup.name,
                input: JSON.stringify({ title: `Note ${done}` }),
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
            { type: "text-delta" as const, id: "t", delta: "Done." },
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

async function chunks(res: Response): Promise<Chunk[]> {
  const body = await res.text();
  return body
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);
}

export type Decision = {
  approvalId: string;
  approved: boolean;
  grant?: boolean;
};

export async function setupGrantChat(
  names: string[] = ["Wren"],
  opts: { notes?: Record<string, string> } = {},
) {
  const db = await getDb();
  const ownerId = await seedUser();
  const fake = await startFakeMcpServer({
    requireAuth: "Bearer grant-test",
    ...(opts.notes ? { notes: opts.notes } : {}),
  });
  const personas: Record<string, string> = {};
  const lookup: Record<string, string> = {};
  const create: Record<string, string> = {};
  const sources: Record<string, string> = {};
  for (const name of names) {
    const personaId = (await createPersona(db, ownerId, { name })).id;
    personas[name] = personaId;
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer grant-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    sources[name] = added.data.id;
    await testToolSource(db, ownerId, { id: added.data.id });
    const [source] = await listToolSourcesWithTools(db, ownerId, personaId);
    for (const [map, toolName] of [
      [lookup, "lookup_note"],
      [create, "create_note"],
    ] as const) {
      const t = source.tools.find((x) => x.name === toolName)!;
      const set = await setToolPermission(db, ownerId, {
        toolId: t.id,
        permission: "approval",
      });
      if (!set.ok) throw new Error(set.error.message);
      map[name] = t.id;
    }
  }

  const deps = (model: unknown) => ({
    db,
    ownerId,
    model: model as never,
    embed: async () => null,
  });

  async function ask(
    name: string,
    model: unknown,
    conversationId?: string,
    text = "Look it up",
  ) {
    const personaId = personas[name];
    const id =
      conversationId ?? (await createConversation(db, ownerId, personaId)).id;
    const res = await handleChat(
      chatRequest({
        conversationId: id,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text }],
        },
      }),
      deps(model),
    );
    return { conversationId: id, res, cs: res.ok ? await chunks(res) : [] };
  }

  async function answer(
    name: string,
    conversationId: string,
    approvals: Decision[],
    model: unknown,
  ) {
    const res = await handleChat(
      chatRequest({ conversationId, personaId: personas[name], approvals }),
      deps(model),
    );
    return { res, cs: res.ok ? await chunks(res) : [] };
  }

  /** Every grant this owner holds. */
  const grants = () =>
    db
      .select()
      .from(sessionReadGrants)
      .where(eq(sessionReadGrants.ownerId, ownerId));

  const calls = (conversationId: string) =>
    db
      .select()
      .from(toolCalls)
      .where(
        and(
          eq(toolCalls.ownerId, ownerId),
          eq(toolCalls.conversationId, conversationId),
        ),
      );

  const lookups = () =>
    fake.calls.filter((c) => c.name === "lookup_note").length;

  return {
    db,
    ownerId,
    fake,
    personas,
    lookup,
    create,
    sources,
    ask,
    answer,
    grants,
    calls,
    lookups,
  };
}

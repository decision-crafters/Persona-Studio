import { randomBytes, randomUUID } from "node:crypto";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { messages, tools as toolsTable } from "@/lib/server/db/schema";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { citationStatuses, getCitation } from "@/lib/server/repos/citations";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import {
  getArtifactDetail,
  saveReplyAsArtifact,
} from "@/lib/server/artifacts/service";
import { listCalls } from "@/lib/server/repos/tool-calls";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { chatRequest, seedUser } from "./helpers";

/**
 * T073 + T072 (409): the chat route with the fake MCP server and the mock model,
 * under the R3 rules (C-11): every call waits for approval; approve runs once; decline
 * runs 0 times; a tool error is reported; write/unknown and off tools are never offered.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Chunk = Record<string, unknown> & { type: string };
async function chunks(res: Response): Promise<Chunk[]> {
  const body = await res.text();
  return body
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);
}
const textOf = (cs: Chunk[]) =>
  cs
    .filter((c) => c.type === "text-delta")
    .map((c) => c.delta)
    .join("");

describe("chat with live tools", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  let lookupId: string;
  let createId: string;
  let sourceId: string;
  const model = createMockChatModel();

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ requireAuth: "Bearer chat-test" });
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer chat-test",
    });
    if (!added.ok) throw new Error(added.error.message);
    sourceId = added.data.id;
    await testToolSource(db, ownerId, { id: sourceId });
    const [source] = await listToolSourcesWithTools(db, ownerId, personaId);
    lookupId = source.tools.find((t) => t.name === "lookup_note")!.id;
    createId = source.tools.find((t) => t.name === "create_note")!.id;
    const set = await setToolPermission(db, ownerId, {
      toolId: lookupId,
      permission: "approval",
    });
    if (!set.ok) throw new Error(set.error.message);
  });
  afterAll(() => fake.close());

  async function ask(text: string, conversationId?: string, m = model) {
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
      { db, ownerId, model: m, embed: async () => null },
    );
    return { conversationId: id, res, cs: await chunks(res) };
  }

  async function answer(
    conversationId: string,
    approvals: { approvalId: string; approved: boolean }[],
    m = model,
  ) {
    const res = await handleChat(
      chatRequest({ conversationId, personaId, approvals }),
      { db, ownerId, model: m, embed: async () => null },
    );
    return { res, cs: res.ok ? await chunks(res) : [] };
  }

  const approvalOf = (cs: Chunk[]) =>
    cs.find((c) => c.type === "tool-approval-request") as
      (Chunk & { approvalId: string; approvalDescriptor: unknown }) | undefined;

  it("asks for approval with a card that names the persona, tool, source and arguments", async () => {
    const before = fake.calls.length;
    const { conversationId, cs } = await ask(
      'What does the note titled "Harbor schedule" say?',
    );
    const req = approvalOf(cs);
    expect(req).toBeDefined();
    expect(req!.approvalDescriptor).toEqual({
      personaId,
      personaName: "Wren",
      toolName: "lookup_note",
      toolSourceName: "Fake notes",
      kind: "read",
      // 027: with the gate open, a read tool's card offers a session grant (25 calls first).
      grantOffer: { allowance: 25 },
    });
    expect(cs.find((c) => c.type === "tool-input-available")?.input).toEqual({
      title: "Harbor schedule",
    });
    // Nothing ran yet, and a pending row exists.
    expect(fake.calls.length).toBe(before);
    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row).toMatchObject({
      status: "pending",
      approvalId: req!.approvalId,
      args: { title: "Harbor schedule" },
    });
  });

  it("runs an approved call exactly once and cites its result as [T1]", async () => {
    const { conversationId, cs } = await ask(
      'What does the note titled "Harbor schedule" say?',
    );
    const { approvalId } = approvalOf(cs)!;
    const before = fake.calls.length;

    const first = await answer(conversationId, [
      { approvalId, approved: true },
    ]);
    expect(first.res.status).toBe(200);
    expect(fake.calls.length).toBe(before + 1);
    expect(textOf(first.cs)).toContain("07:40");
    expect(textOf(first.cs)).toContain("[T1]");
    const citation = first.cs.find((c) => c.type === "data-citation") as
      (Chunk & { data: Record<string, unknown> }) | undefined;
    expect(citation?.data).toMatchObject({
      n: "T1",
      kind: "tool_result",
      sourceKind: "tool",
      sourceTitle: "lookup_note · Fake notes",
    });
    expect(String(citation!.data.passage)).toContain("07:40");

    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row).toMatchObject({ status: "completed" });
    expect(row.decidedAt).toBeInstanceOf(Date);

    // The saved message shows the decision with its time, and the result.
    const saved = (await listMessages(db, ownerId, conversationId)).at(-1)!;
    const part = (saved.parts as Chunk[]).find(
      (p) => p.type === "dynamic-tool",
    );
    expect(part).toMatchObject({
      state: "output-available",
      approval: {
        approved: true,
        descriptor: { decidedBy: "you", toolName: "lookup_note" },
      },
    });

    // Replaying the same approval is refused and runs nothing.
    const replay = await answer(conversationId, [
      { approvalId, approved: true },
    ]);
    expect(replay.res.status).toBe(409);
    expect(fake.calls.length).toBe(before + 1);
  });

  it("never runs a declined call, and the decline stands", async () => {
    const { conversationId, cs } = await ask(
      'What does the note titled "Harbor schedule" say?',
    );
    const { approvalId } = approvalOf(cs)!;
    const before = fake.calls.length;

    const declined = await answer(conversationId, [
      { approvalId, approved: false },
    ]);
    expect(declined.res.status).toBe(200);
    expect(fake.calls.length).toBe(before);
    expect(textOf(declined.cs)).toMatch(/won't look that up/);
    expect(declined.cs.some((c) => c.type === "tool-output-denied")).toBe(true);
    const [row] = await listCalls(db, ownerId, conversationId);
    expect(row.status).toBe("declined");

    const flip = await answer(conversationId, [{ approvalId, approved: true }]);
    expect(flip.res.status).toBe(409);
    expect(fake.calls.length).toBe(before);
  });

  it("reports a tool error on the card and in the reply", async () => {
    fake.options.failLookup = true;
    try {
      const { conversationId, cs } = await ask(
        'What does the note titled "Harbor schedule" say?',
      );
      const { approvalId } = approvalOf(cs)!;
      const r = await answer(conversationId, [{ approvalId, approved: true }]);
      expect(r.cs.find((c) => c.type === "tool-output-error")?.errorText).toBe(
        "Notes service is down.",
      );
      // Only the call failed; the reply itself completed.
      const saved = (await listMessages(db, ownerId, conversationId)).at(-1)!;
      expect(saved.metadata?.status).toBe("complete");
      expect(textOf(r.cs)).toMatch(/failed/);
      const [row] = await listCalls(db, ownerId, conversationId);
      expect(row).toMatchObject({
        status: "failed",
        error: "Notes service is down.",
      });
    } finally {
      fake.options.failLookup = false;
    }
  });

  it("refuses an approval whose arguments changed after the request (409)", async () => {
    const { conversationId, cs } = await ask(
      'What does the note titled "Harbor schedule" say?',
    );
    const { approvalId } = approvalOf(cs)!;
    // Tamper with the stored tool input.
    const [saved] = (await listMessages(db, ownerId, conversationId)).slice(-1);
    const parts = (saved.parts as Chunk[]).map((p) =>
      p.type === "dynamic-tool" ? { ...p, input: { title: "Secrets" } } : p,
    );
    await db.update(messages).set({ parts }).where(eq(messages.id, saved.id));
    const before = fake.calls.length;
    const r = await answer(conversationId, [{ approvalId, approved: true }]);
    expect(r.res.status).toBe(409);
    expect(fake.calls.length).toBe(before);
  });

  describe("a second approval in the same reply", () => {
    /** Calls `lookup_note` for each title in turn, then says `text`. */
    const inTurn = (titles: string[], text: string) => {
      let n = 0;
      const usage = {
        inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 1, text: 1, reasoning: 0 },
      };
      return new MockLanguageModelV4({
        provider: "mock",
        modelId: "mock",
        doStream: async (options) => {
          const title = titles[n++];
          const name = options.tools!.find((t) =>
            t.name.endsWith("__lookup_note"),
          )!.name;
          return {
            stream: simulateReadableStream({
              chunks: (title
                ? [
                    {
                      type: "tool-call" as const,
                      toolCallId: `call-${randomUUID()}`,
                      toolName: name,
                      input: JSON.stringify({ title }),
                    },
                    {
                      type: "finish" as const,
                      usage,
                      finishReason: {
                        unified: "tool-calls" as const,
                        raw: "tool_calls",
                      },
                    },
                  ]
                : [
                    { type: "text-start" as const, id: "t" },
                    { type: "text-delta" as const, id: "t", delta: text },
                    { type: "text-end" as const, id: "t" },
                    {
                      type: "finish" as const,
                      usage,
                      finishReason: { unified: "stop" as const, raw: "stop" },
                    },
                  ]) as never[],
            }),
          };
        },
      });
    };
    const play = async (m: MockLanguageModelV4, decisions: boolean[]) => {
      const first = await ask("Check the notes", undefined, m);
      let cs = first.cs;
      for (const approved of decisions) {
        const { approvalId } = approvalOf(cs)!;
        cs = (await answer(first.conversationId, [{ approvalId, approved }], m))
          .cs;
      }
      const saved = (await listMessages(db, ownerId, first.conversationId)).at(
        -1,
      )!;
      const cited = (saved.parts as Chunk[])
        .filter((p) => p.type === "data-citation")
        .map(
          (p) => p.data as { n: string; passage: string; toolCallId?: string },
        );
      return {
        cited,
        meta: saved.metadata!,
        conversationId: first.conversationId,
      };
    };

    it("cites both results, each opening its own", async () => {
      const before = fake.calls.length;
      const { cited, meta, conversationId } = await play(
        inTurn(["Harbor schedule", "Lamp log"], "Ferry [T1], lamp [T2]."),
        [true, true],
      );
      expect(cited.map((c) => c.n).sort()).toEqual(["T1", "T2"]);
      const of = (n: string) => cited.find((c) => c.n === n)!;
      expect(of("T1").passage).toContain("07:40");
      expect(of("T1").passage).not.toBe(of("T2").passage);
      const rows = await listCalls(db, ownerId, conversationId);
      for (const [n, title] of [
        ["T1", "Harbor schedule"],
        ["T2", "Lamp log"],
      ])
        expect(rows.find((r) => r.id === of(n).toolCallId)?.args).toEqual({
          title,
        });
      expect(meta.invalidMarkers).toEqual([]);
      expect(meta.grounded).toBe(true);
      // Bringing a result back runs nothing again.
      expect(fake.calls.length).toBe(before + 2);
    });
    it("says a tool result is current, when opened and on reload, never removed", async () => {
      const { conversationId } = await play(
        inTurn(["Harbor schedule", "Lamp log"], "Ferry [T1], lamp [T2]."),
        [true, true],
      );
      const reply = (await listMessages(db, ownerId, conversationId)).at(-1)!;
      const ids = (reply.parts as Chunk[])
        .filter((p) => p.type === "data-citation")
        .map((p) => (p.data as { citationId: string }).citationId);
      expect(ids).toHaveLength(2);
      for (const id of ids)
        expect((await getCitation(db, ownerId, id))?.status).toBe("current");
      const onReload = await citationStatuses(db, ownerId, [reply.id]);
      expect(ids.map((id) => onReload.get(id))).toEqual(["current", "current"]);
    });
    it("keeps saying so in an artifact saved from the reply", async () => {
      const { conversationId } = await play(
        inTurn(["Harbor schedule"], "Ferry [T1]."),
        [true],
      );
      const reply = (await listMessages(db, ownerId, conversationId)).at(-1)!;
      setBlobStoreForTests(memoryBlobStore());
      const saved = await saveReplyAsArtifact(db, ownerId, {
        personaId,
        messageId: reply.id,
      });
      if (!saved.ok) throw new Error(saved.error.message);
      const detail = await getArtifactDetail(db, ownerId, {
        artifactId: saved.data.artifactId,
      });
      expect(
        detail.ok && detail.data.citations.map((c) => [c.n, c.kind, c.status]),
      ).toEqual([["T1", "tool_result", "current"]]);
    });
    it("a reply that cites only the earlier result is grounded", async () => {
      const { cited, meta } = await play(
        inTurn(["Harbor schedule", "Lamp log"], "Ferry [T1]."),
        [true, false],
      );
      expect(cited.map((c) => c.n)).toEqual(["T1"]);
      expect(meta.grounded).toBe(true);
    });
    it("a declined call can't be cited, before or after one that ran", async () => {
      const a = await play(
        inTurn(["Harbor schedule", "Lamp log"], "Ferry [T1], lamp [T2]."),
        [false, true],
      );
      expect(a.cited.map((c) => c.n)).toEqual(["T2"]);
      const b = await play(
        inTurn(["Harbor schedule", "Lamp log"], "Ferry [T1], lamp [T2]."),
        [true, false],
      );
      expect(b.cited.map((c) => c.n)).toEqual(["T1"]);
      expect(b.meta.invalidMarkers).toEqual(["T2"]);
    });
    it("a later reply can't cite an earlier reply's results", async () => {
      const one = await play(inTurn(["Harbor schedule"], "Ferry [T1]."), [
        true,
      ]);
      const m = inTurn([], "As I found, ferry [T1].");
      await ask("And again?", one.conversationId, m);
      const saved = (await listMessages(db, ownerId, one.conversationId)).at(
        -1,
      )!;
      expect(
        (saved.parts as Chunk[]).filter((p) => p.type === "data-citation"),
      ).toEqual([]);
      // Nor when it resumes after an approval of its own.
      const two = inTurn(["Lamp log"], "Ferry [T2].");
      const first = await ask("Once more", one.conversationId, two);
      await answer(
        one.conversationId,
        [{ approvalId: approvalOf(first.cs)!.approvalId, approved: true }],
        two,
      );
      const last = (await listMessages(db, ownerId, one.conversationId)).at(
        -1,
      )!;
      expect(
        (last.parts as Chunk[]).filter((p) => p.type === "data-citation"),
      ).toEqual([]);
    });
    it("three approvals: every result stays citable", async () => {
      const { cited } = await play(
        inTurn(
          ["Harbor schedule", "Lamp log", "Harbor schedule"],
          "One [T1], two [T2], three [T3].",
        ),
        [true, true, true],
      );
      expect(cited.map((c) => c.n).sort()).toEqual(["T1", "T2", "T3"]);
      expect(new Set(cited.map((c) => c.toolCallId)).size).toBe(3);
    });
  });

  it("decides several pending approvals independently", async () => {
    const twoCalls = new MockLanguageModelV4({
      provider: "mock",
      modelId: "mock",
      doStream: async (options) => {
        const usage = {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        };
        const name = options.tools!.find((t) =>
          t.name.endsWith("__lookup_note"),
        )!.name;
        if (options.prompt.at(-1)!.role === "tool")
          return (createMockChatModel() as MockLanguageModelV4).doStream(
            options as never,
          ) as never;
        return {
          stream: simulateReadableStream({
            chunks: ["Harbor schedule", "Lamp log"]
              .map((title, i) => ({
                type: "tool-call" as const,
                toolCallId: `call-${randomUUID()}-${i}`,
                toolName: name,
                input: JSON.stringify({ title }),
              }))
              .concat([
                {
                  type: "finish",
                  usage,
                  finishReason: { unified: "tool-calls", raw: "tool_calls" },
                } as never,
              ]),
          }),
        };
      },
    });
    const { conversationId, cs } = await ask(
      "Check two notes",
      undefined,
      twoCalls,
    );
    const requests = cs.filter(
      (c) => c.type === "tool-approval-request",
    ) as (Chunk & { approvalId: string })[];
    expect(requests).toHaveLength(2);

    // Answering only one is refused: the reply continues when both are answered.
    const partial = await answer(
      conversationId,
      [{ approvalId: requests[0].approvalId, approved: true }],
      twoCalls,
    );
    expect(partial.res.status).toBe(400);

    const before = fake.calls.length;
    const r = await answer(
      conversationId,
      [
        { approvalId: requests[0].approvalId, approved: true },
        { approvalId: requests[1].approvalId, approved: false },
      ],
      twoCalls,
    );
    expect(r.res.status).toBe(200);
    expect(fake.calls.slice(before)).toEqual([
      { name: "lookup_note", arguments: { title: "Harbor schedule" } },
    ]);
    const statuses = (await listCalls(db, ownerId, conversationId))
      .map((c) => c.status)
      .sort();
    expect(statuses).toEqual(["completed", "declined"]);
  });

  it("never offers off tools to the model; a write tool only once enabled (R11)", async () => {
    // R3 kept write tools locked; R11 (after the 009 review passed) allows them at
    // needs-approval. A write tool left off is never offered.
    await db
      .update(toolsTable)
      .set({ permission: "off" })
      .where(eq(toolsTable.id, createId));
    let offered: string[] = [];
    const spy = new MockLanguageModelV4({
      provider: "mock",
      modelId: "mock",
      doStream: async (options) => {
        offered = (options.tools ?? []).map((t) => t.name);
        return (createMockChatModel("Fine.") as MockLanguageModelV4).doStream(
          options as never,
        ) as never;
      },
    });
    await ask("Create a note please", undefined, spy);
    // R4 (C-12): the internal memory tool is always offered next to the MCP tools, and
    // (012 US9) so is the schedule-proposal tool. Artifact proposals (011, #182) are
    // offered too. Each only writes a proposal.
    expect(offered).toEqual([
      "fake_notes__lookup_note",
      "propose_memory",
      "propose_schedule",
      "propose_artifact",
      "propose_artifact_revision",
    ]);

    await setToolPermission(db, ownerId, {
      toolId: lookupId,
      permission: "off",
    });
    const before = fake.calls.length;
    const { cs } = await ask(
      'What does the note titled "Harbor schedule" say?',
      undefined,
      spy,
    );
    expect(offered).toEqual([
      "propose_memory",
      "propose_schedule",
      "propose_artifact",
      "propose_artifact_revision",
    ]);
    expect(approvalOf(cs)).toBeUndefined();
    expect(fake.calls.length).toBe(before);
    await setToolPermission(db, ownerId, {
      toolId: lookupId,
      permission: "approval",
    });
  });

  it("answers from knowledge with a banner when a source is unreachable", async () => {
    await fake.close();
    const { res, cs } = await ask(
      'What does the note titled "Harbor schedule" say?',
    );
    expect(res.status).toBe(200);
    const banner = cs.find((c) => c.type === "data-tool-source-error") as
      (Chunk & { data: { sourceName: string; message: string } }) | undefined;
    expect(banner?.data).toEqual({
      sourceName: "Fake notes",
      message: "Couldn't reach the server",
    });
    expect(approvalOf(cs)).toBeUndefined();
    expect(textOf(cs)).toMatch(/knowledge doesn't cover/);
    fake = await startFakeMcpServer({ requireAuth: "Bearer chat-test" });
  });
});

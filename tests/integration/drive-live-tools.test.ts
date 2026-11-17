import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { createConversation } from "@/lib/server/repos/conversations";
import { listCalls } from "@/lib/server/repos/tool-calls";
import { chatRequest } from "./helpers";
import { connectFakeDrive, DRIVE_READ_TOOLS } from "./drive-helpers";
import { scriptedModel } from "./scripted-model";

/**
 * 006 T054 (US4-1, US4-2; existing R11 rules): Google's Drive tools used live in chat,
 * against the fake Drive server. The persona reads a file through `read_file_content`
 * after approval, with the result cited as [T1]. `create_file` at "needs approval" shows
 * a card with the exact arguments, runs once when approved and not at all when declined.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

type Chunk = Record<string, unknown> & { type: string };
const chunksOf = async (res: Response): Promise<Chunk[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Chunk);
const textOf = (cs: Chunk[]) =>
  cs
    .filter((c) => c.type === "text-delta")
    .map((c) => String(c.delta))
    .join("");

const READ = "fake_drive__read_file_content";
const CREATE = "fake_drive__create_file";
const CREATE_ARGS = {
  title: "Lamp notes",
  textContent: "Relit on 3 May 1923.",
  contentMimeType: "text/plain",
};

describe("Drive tools live in chat (US4)", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;

  beforeAll(async () => {
    ctx = await connectFakeDrive({
      tools: [...DRIVE_READ_TOOLS, "create_file"],
    });
  });
  afterAll(() => ctx.fake.close());

  const calls = (name: string) =>
    ctx.fake.calls.filter((c) => c.name === name).length;

  async function ask(
    model: ReturnType<typeof scriptedModel>,
    text: string,
  ): Promise<{ conversationId: string; cs: Chunk[] }> {
    const conversationId = (
      await createConversation(ctx.db, ctx.ownerId, ctx.personaId)
    ).id;
    const cs = await chunksOf(
      await handleChat(
        chatRequest({
          conversationId,
          personaId: ctx.personaId,
          message: {
            id: `u-${randomUUID()}`,
            role: "user",
            parts: [{ type: "text", text }],
          },
        }),
        { db: ctx.db, ownerId: ctx.ownerId, model, embed: async () => null },
      ),
    );
    return { conversationId, cs };
  }

  async function decide(
    model: ReturnType<typeof scriptedModel>,
    conversationId: string,
    approvalId: string,
    approved: boolean,
  ) {
    return chunksOf(
      await handleChat(
        chatRequest({
          conversationId,
          personaId: ctx.personaId,
          approvals: [{ approvalId, approved }],
        }),
        { db: ctx.db, ownerId: ctx.ownerId, model, embed: async () => null },
      ),
    );
  }

  const approvalOf = (cs: Chunk[]) =>
    cs.find((c) => c.type === "tool-approval-request") as
      | (Chunk & {
          approvalId: string;
          approvalDescriptor: Record<string, unknown>;
        })
      | undefined;

  it("reads a file through read_file_content, with a cited result", async () => {
    const model = scriptedModel(
      "Let me read the log.",
      { toolName: READ, input: { fileId: "docLighthouseLog01" } },
      { afterTool: "The log says the lamp was relit on 3 May 1923 [T1]." },
    );
    const { conversationId, cs } = await ask(model, "Read the keeper's log.");
    expect(model.seen[0].tools).toContain(READ);
    const req = approvalOf(cs);
    expect(req?.approvalDescriptor).toMatchObject({
      toolName: "read_file_content",
      toolSourceName: "Fake Drive",
      kind: "read",
    });
    const before = calls("read_file_content");
    const answer = await decide(model, conversationId, req!.approvalId, true);
    expect(calls("read_file_content")).toBe(before + 1);
    expect(textOf(answer)).toContain("[T1]");
    const citation = answer.find((c) => c.type === "data-citation") as
      (Chunk & { data: Record<string, unknown> }) | undefined;
    expect(citation?.data).toMatchObject({
      n: "T1",
      kind: "tool_result",
      sourceTitle: "read_file_content · Fake Drive",
    });
    expect(String(citation!.data.passage)).toContain("3 May 1923");
  });

  it("create_file shows a card with the exact arguments and runs once when approved", async () => {
    const model = scriptedModel(
      "I'll create it.",
      { toolName: CREATE, input: CREATE_ARGS },
      { afterTool: "Created." },
    );
    const before = ctx.fake.drive!.created.length;
    const { conversationId, cs } = await ask(model, "Create lamp notes.");
    const req = approvalOf(cs);
    expect(req?.approvalDescriptor).toMatchObject({
      toolName: "create_file",
      toolSourceName: "Fake Drive",
    });
    expect(req!.approvalDescriptor.kind).not.toBe("read");
    expect(cs.find((c) => c.type === "tool-input-available")?.input).toEqual(
      CREATE_ARGS,
    );
    // Nothing runs before approval.
    expect(ctx.fake.drive!.created.length).toBe(before);
    await decide(model, conversationId, req!.approvalId, true);
    expect(ctx.fake.drive!.created.length).toBe(before + 1);
    expect(ctx.fake.drive!.created.at(-1)?.title).toBe("Lamp notes");
    const rows = await listCalls(ctx.db, ctx.ownerId, conversationId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      approvalId: req!.approvalId,
      status: "completed",
    });
  });

  it("create_file doesn't run when declined", async () => {
    const model = scriptedModel("I'll create it.", {
      toolName: CREATE,
      input: CREATE_ARGS,
    });
    const before = ctx.fake.drive!.created.length;
    const { conversationId, cs } = await ask(model, "Create lamp notes.");
    const { approvalId } = approvalOf(cs)!;
    await decide(model, conversationId, approvalId, false);
    expect(ctx.fake.drive!.created.length).toBe(before);
    const rows = await listCalls(ctx.db, ctx.ownerId, conversationId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ approvalId, status: "declined" });
  });
});

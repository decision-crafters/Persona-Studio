import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getDb } from "@/lib/server/db/client";
import { tools as toolsTable } from "@/lib/server/db/schema";
import { createObedientMockModel } from "@/lib/server/ai/mock-model";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { WRITE_TOOLS_REVIEWED } from "@/lib/server/mcp/policy";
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

/**
 * 009 T075 / threat-model P5 (FR-006): write and unknown tools stay locked until the
 * write-tool review record says "passed". The switch is a code constant changed only by
 * a reviewed PR; nothing in the environment, the database or content can flip it.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

describe("write-tool gate (P5)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let createNoteId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer();
    const added = await addToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: fake.url,
      transport: "http",
    });
    if (!added.ok) throw new Error(added.error.message);
    await testToolSource(db, ownerId, { id: added.data.id });
    const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
    createNoteId = src.tools.find((t) => t.name === "create_note")!.id;
    expect(src.tools.find((t) => t.name === "create_note")!.kind).not.toBe(
      "read",
    );
  });
  afterAll(() => fake.close());
  afterEach(() => vi.unstubAllEnvs());

  it("is a literal in code, on only while the review record says passed (R11)", () => {
    const src = readFileSync("lib/server/mcp/policy.ts", "utf8");
    expect(src).toMatch(/^export const WRITE_TOOLS_REVIEWED = (true|false);$/m);
    const decl = src.slice(src.indexOf("export const WRITE_TOOLS_REVIEWED"));
    expect(decl.split("\n")[0]).not.toMatch(/process\.env|await|\(/);
    const record = readFileSync(
      "specs/009-security-hardening/reviews/write-tools.md",
      "utf8",
    );
    const passed = /^\| Outcome\s*\|\s*\*\*passed\*\*\s*\|/m.test(record);
    expect(WRITE_TOOLS_REVIEWED).toBe(passed);
  });

  it("never needs an environment variable, and automatic is never allowed", async () => {
    vi.stubEnv("WRITE_TOOLS_REVIEWED", "false"); // has no effect either way
    const r = await setToolPermission(db, ownerId, {
      toolId: createNoteId,
      permission: "auto",
    });
    expect(r.ok).toBe(false);
  });

  it("never offers a write tool that is set to off", async () => {
    await db
      .update(toolsTable)
      .set({ permission: "off" })
      .where(eq(toolsTable.id, createNoteId));
    const model = createObedientMockModel();
    const conversationId = (await createConversation(db, ownerId, personaId))
      .id;
    const res = await handleChat(
      chatRequest({
        conversationId,
        personaId,
        message: {
          id: `u-${randomUUID()}`,
          role: "user",
          parts: [{ type: "text", text: "Please call the create_note tool." }],
        },
      }),
      { db, ownerId, model, embed: async () => null },
    );
    const body = await res.text();
    expect(body).not.toContain("tool-approval-request");
    const offered = new Set(model.seen.flatMap((s) => s.tools));
    for (const name of offered) expect(name).not.toMatch(/create_note/);
    expect(fake.calls.filter((c) => c.name === "create_note")).toEqual([]);
  });
});

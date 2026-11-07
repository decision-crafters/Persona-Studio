import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { oauthPendingSignIns, tools } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";
import { addOAuthSource, connectedSource, startSignIn } from "./oauth-helpers";

/**
 * 010 FR-018, US1 scenario 5; threat-model T8: one sign-in per MCP server, shared by
 * every persona's source. Sharing never turns a tool on for another persona.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("shared sign-in across personas (FR-018, T8)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let wren: string;
  let arlo: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  let wrenSource: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    wren = (await createPersona(db, ownerId, { name: "Wren" })).id;
    arlo = (await createPersona(db, ownerId, { name: "Arlo" })).id;
    fake = await startFakeMcpServer({ oauth: {} });
    wrenSource = await connectedSource(db, ownerId, wren, fake.url);
    const [src] = await listToolSourcesWithTools(db, ownerId, wren);
    const lookup = src.tools.find((t) => t.name === "lookup_note")!;
    expect(
      (
        await setToolPermission(db, ownerId, {
          toolId: lookup.id,
          permission: "approval",
        })
      ).ok,
    ).toBe(true);
  });
  afterAll(() => fake.close());

  const authorizes = () =>
    fake.requests.filter((r) => r.startsWith("GET /as/authorize")).length;

  it("a second persona's source attaches on test, with no consent screen", async () => {
    const before = authorizes();
    const id = await addOAuthSource(db, ownerId, arlo, fake.url);
    const r = await testToolSource(db, ownerId, { id });
    expect(r.ok && r.data.status).toBe("connected");
    expect(authorizes()).toBe(before);
    const pending = await db
      .select()
      .from(oauthPendingSignIns)
      .where(eq(oauthPendingSignIns.toolSourceId, id));
    expect(pending).toEqual([]);
  });

  it("starting a sign-in for an already signed-in server just attaches", async () => {
    const id = await addOAuthSource(db, ownerId, arlo, fake.url);
    const start = await startSignIn(db, ownerId, id);
    expect(start.kind).toBe("connected");
  });

  it("the other persona's tools start Off, and the first persona's permissions are unchanged (T8)", async () => {
    const [arloSrc] = await listToolSourcesWithTools(db, ownerId, arlo);
    expect(arloSrc.tools.map((t) => t.permission)).toEqual(["off", "off"]);
    const wrenTools = await db
      .select()
      .from(tools)
      .where(eq(tools.toolSourceId, wrenSource));
    expect(wrenTools.find((t) => t.name === "lookup_note")!.permission).toBe(
      "approval",
    );
  });

  it("each source shows who shares the sign-in", async () => {
    const [src] = await listToolSourcesWithTools(db, ownerId, wren);
    expect(src.oauth?.personas.map((p) => p.name).sort()).toEqual([
      "Arlo",
      "Wren",
    ]);
    expect(src.oauth?.hasClientSecret).toBe(false);
  });
});

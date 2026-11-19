import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { researchRuns, toolSources, tools } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import {
  listSearchTools,
  requestResearchStop,
  startResearchRun,
} from "@/lib/server/runs/engine";
import { getResearchRun } from "@/lib/server/repos/research";
import { seedUser } from "./helpers";

/**
 * 007 T032 (FR-002, research R4): a tool that needs a run grant is refused without it,
 * stored as a run grant with it, and its saved permission never changes. While the review
 * literal is off, grants are refused. Write tools aren't offered. (The workflow start
 * itself is stubbed: these tests stop at the database.)
 */
describe("research run grant (server)", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  const toolIds: Record<string, string> = {};
  const noStart = async () => ({ runId: `wrun-${randomUUID()}` });

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser("Research Grant");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Search",
        url: "https://mcp.example/mcp",
      })
      .returning();
    for (const [name, kind, permission] of [
      ["web_search", "unknown", "approval"],
      ["lookup", "read", "approval"],
      ["post_note", "write", "approval"],
      ["disabled_search", "read", "off"],
    ] as const)
      toolIds[name] = (
        await db
          .insert(tools)
          .values({
            id: randomUUID(),
            ownerId,
            toolSourceId: source.id,
            name,
            kind,
            permission,
            fingerprint: `fp-${name}`,
          })
          .returning()
      )[0].id;
  });

  const start = (
    toolName: string,
    extra: { grant?: boolean } = {},
    reviewed = true,
  ) =>
    startResearchRun(
      db,
      ownerId,
      {
        personaId,
        question: "When was the lamp relit?",
        searchToolId: toolIds[toolName],
        ...extra,
      },
      { reviewed, start: noStart },
    );

  it("lists only eligible search tools, each needing a grant", async () => {
    const list = await listSearchTools(db, ownerId, personaId);
    expect(list.map((t) => t.toolName).sort()).toEqual([
      "lookup",
      "web_search",
    ]);
    expect(list.every((t) => t.needsGrant)).toBe(true);
    expect(list[0].sourceName).toBe("Search");
  });

  it("refuses a tool that needs a grant without one", async () => {
    const r = await start("web_search");
    expect(!r.ok && r.error.code).toBe("invalid_input");
  });

  it("stores the grant with the tool's fingerprint and leaves its permission alone", async () => {
    const r = await start("web_search", { grant: true });
    if (!r.ok) throw new Error(r.error.message);
    const [row] = await db
      .select()
      .from(researchRuns)
      .where(eq(researchRuns.runId, r.data.runId));
    expect(row.searchGrant).toBe("run_grant");
    expect(row.grantedAt).toBeInstanceOf(Date);
    expect(row.searchToolFingerprint).toBe("fp-web_search");
    const [t] = await db
      .select()
      .from(tools)
      .where(eq(tools.id, toolIds.web_search));
    expect(t.permission).toBe("approval");
  });

  it("refuses write and switched-off tools, even with a grant", async () => {
    for (const name of ["post_note", "disabled_search"]) {
      const r = await start(name, { grant: true });
      expect(r.ok).toBe(false);
    }
  });

  it("refuses every grant while the review literal is off", async () => {
    const r = await start("web_search", { grant: true }, false);
    expect(!r.ok && (r.error.issues as { reason?: string }).reason).toBe(
      "grant_not_reviewed",
    );
  });

  it("another owner can't start a run with this persona's tool", async () => {
    const other = await seedUser("Grant Intruder");
    const r = await startResearchRun(
      db,
      other,
      {
        personaId,
        question: "Anything?",
        searchToolId: toolIds.web_search,
        grant: true,
      },
      { reviewed: true, start: noStart },
    );
    expect(!r.ok && r.error.code).toBe("not_found");
  });

  it("Stop ends a run whose workflow has already ended; a live one only gets the flag", async () => {
    const p = (await createPersona(db, ownerId, { name: "Stuck" })).id;
    const [src] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId: p,
        name: "S",
        url: "http://127.0.0.1:9/mcp",
      })
      .returning();
    const [t] = await db
      .insert(tools)
      .values({
        id: randomUUID(),
        ownerId,
        toolSourceId: src.id,
        name: "web_search",
        kind: "read",
        permission: "auto",
      })
      .returning();
    const startOne = async () => {
      const r = await startResearchRun(
        db,
        ownerId,
        { personaId: p, question: "Is this run stuck?", searchToolId: t.id },
        { start: noStart },
      );
      if (!r.ok) throw new Error(r.error.message);
      return r.data.runId;
    };
    const live = await startOne();
    expect(
      (
        await requestResearchStop(db, ownerId, live, {
          workflowStatus: async () => "running",
        })
      ).ok,
    ).toBe(true);
    const liveRow = (await getResearchRun(db, ownerId, live))!.run;
    expect(liveRow).toMatchObject({ status: "queued", stopRequested: true });

    // Its workflow ended without finishing the run: Stop ends it, so the persona is free.
    expect(
      (
        await requestResearchStop(db, ownerId, live, {
          workflowStatus: async () => "completed",
        })
      ).ok,
    ).toBe(true);
    expect((await getResearchRun(db, ownerId, live))!.run.status).toBe(
      "stopped",
    );
    expect((await startOne()).length).toBeGreaterThan(0);
  });

  it("refuses a read tool that can't search, even if sent directly", async () => {
    const p = (await createPersona(db, ownerId, { name: "Metadata only" })).id;
    const [src] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId: p,
        name: "Files",
        url: "http://127.0.0.1:9/mcp",
      })
      .returning();
    const [t] = await db
      .insert(tools)
      .values({
        id: randomUUID(),
        ownerId,
        toolSourceId: src.id,
        name: "get_file_metadata",
        kind: "read",
        permission: "auto",
      })
      .returning();
    expect(await listSearchTools(db, ownerId, p)).toEqual([]);
    const r = await startResearchRun(
      db,
      ownerId,
      { personaId: p, question: "What is in my files?", searchToolId: t.id },
      { start: noStart },
    );
    expect(!r.ok && r.error.code).toBe("invalid_input");
  });
});

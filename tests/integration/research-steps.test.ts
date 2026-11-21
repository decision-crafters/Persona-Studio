import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  researchRuns,
  researchSteps,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  getResearchBrief,
  getResearchRun,
  listResearchCitations,
  listResearchSteps,
  requestStop,
} from "@/lib/server/repos/research";
import {
  beginRun,
  composeBrief,
  finishRun,
  readPageStep,
  searchStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T022 (FR-003, FR-005, FR-009, SC-004; research R6, R7): each step called directly,
 * against PGlite, the fake search server and the synthetic fixture pages.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

describe("research steps", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let toolId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  const newRun = async (
    limits: { maxSearches?: number; maxPages?: number } = {},
  ) => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: toolId,
      searchGrant: "auto",
      ...limits,
    });
    const begun = await beginRun(runId);
    expect("skip" in begun).toBe(false);
    return runId;
  };
  const research = async (runId: string) =>
    (
      await db.select().from(researchRuns).where(eq(researchRuns.runId, runId))
    )[0];

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Steps");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    fake = await startFakeMcpServer({
      research: {
        results: [
          {
            url: `${FIXTURE_ORIGIN}/lamp-history`,
            title: "Lamp history",
            snippet: "Relit",
          },
          {
            url: `${FIXTURE_ORIGIN}/keeper-log`,
            title: "Keeper's log",
            snippet: "3 March",
          },
        ],
      },
    });
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Fake search",
        url: fake.url,
      })
      .returning();
    toolId = (
      await db
        .insert(tools)
        .values({
          id: randomUUID(),
          ownerId,
          toolSourceId: source.id,
          name: "web_search",
          kind: "read",
          permission: "auto",
          annotations: { readOnlyHint: true },
        })
        .returning()
    )[0].id;
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    await fake.close();
  });

  it("beginRun starts a queued run once; a second call skips", async () => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: toolId,
      searchGrant: "auto",
    });
    const first = await beginRun(runId);
    expect(first).toMatchObject({
      question: "When was the lamp at Cape Wren relit?",
      searchTool: { name: "web_search" },
      limits: { maxSearches: 5, maxPages: 10 },
    });
    expect(await beginRun(runId)).toEqual({ skip: true });
    expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
      "running",
    );
  });

  it("beginRun claims the run only after the search tool loads, so a retry can begin it", async () => {
    const [closed] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Gone",
        url: "http://127.0.0.1:9/mcp",
      })
      .returning();
    const [t] = await db
      .insert(tools)
      .values({
        id: randomUUID(),
        ownerId,
        toolSourceId: closed.id,
        name: "web_search",
        kind: "read",
        permission: "auto",
      })
      .returning();
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: t.id,
      searchGrant: "auto",
    });
    await expect(beginRun(runId)).rejects.toThrow();
    expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
      "queued",
    );
    // The source comes back: the retry begins the run.
    await db
      .update(toolSources)
      .set({ url: fake.url })
      .where(eq(toolSources.id, closed.id));
    expect(await beginRun(runId)).toHaveProperty("question");
    expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
      "running",
    );
  });

  it("concurrent searches never exceed the limit (SC-004)", async () => {
    const runId = await newRun({ maxSearches: 2 });
    const out = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        searchStep(runId, `call-${i}`, { query: "lamp" }),
      ),
    );
    expect(out.filter((o) => "results" in o)).toHaveLength(2);
    expect(out.filter((o) => "limitReached" in o).length).toBe(3);
    expect(await research(runId)).toMatchObject({
      searchesUsed: 2,
      limitReached: true,
    });
  });

  it("a replayed tool call returns its recorded result without charging again", async () => {
    const runId = await newRun();
    const a = await searchStep(runId, "call-x", { query: "lamp" });
    const b = await searchStep(runId, "call-x", { query: "lamp" });
    expect(b).toEqual(a);
    expect((await research(runId)).searchesUsed).toBe(1);
    expect("results" in a && a.results[0].url).toBe(
      `${FIXTURE_ORIGIN}/lamp-history`,
    );
  });

  it("reads a page once: the same normalized URL costs no budget", async () => {
    const runId = await newRun();
    const first = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    expect(first).toMatchObject({ title: "Cape Wren lamp history" });
    expect("text" in first && first.text).toContain("relit on 3 March 1898");
    const again = await readPageStep(runId, "r2", {
      url: `${FIXTURE_ORIGIN.toUpperCase().replace("HTTPS", "https")}/lamp-history?utm_source=x#top`,
    });
    expect("pageId" in again && "pageId" in first && again.pageId).toBe(
      "pageId" in first && first.pageId,
    );
    expect((await research(runId)).pagesUsed).toBe(1);
  });

  it("a refused address writes a skip step and keeps the claim", async () => {
    const runId = await newRun();
    const r = await readPageStep(runId, "r-private", {
      url: "https://10.0.0.5/admin",
    });
    expect(r).toMatchObject({ skipped: true });
    expect((await research(runId)).pagesUsed).toBe(1);
    const steps = await listResearchSteps(db, ownerId, runId);
    expect(steps.at(-1)).toMatchObject({ kind: "skip" });
  });

  it("take_note accepts only a verbatim quote", async () => {
    const runId = await newRun();
    const page = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    if (!("pageId" in page)) throw new Error("no page");
    expect(
      await takeNoteStep(runId, "n-bad", {
        pageId: page.pageId,
        quote: "The lamp was relit in 1999",
      }),
    ).toEqual({ rejected: "quote not found in page" });
    const ok = await takeNoteStep(runId, "n-good", {
      pageId: page.pageId,
      quote:
        "The lamp at Cape Wren was relit on 3 March 1898 by keeper Ada Moss",
      note: "The date.",
    });
    expect(ok).toEqual({ noteId: `${runId}:n-good` });
  });

  it("composes a grounded brief from notes and finishes the run", async () => {
    const runId = await newRun();
    const page = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    if (!("pageId" in page)) throw new Error("no page");
    await takeNoteStep(runId, "n1", {
      pageId: page.pageId,
      quote: "relit on 3 March 1898 by keeper Ada Moss",
    });
    const brief = await composeBrief(runId, { incomplete: false });
    expect(brief).toMatchObject({ grounded: true, citations: 1 });
    await finishRun(runId, "complete");
    expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
      "complete",
    );
    expect((await getResearchBrief(db, ownerId, runId))!.grounded).toBe(true);
    const cites = await listResearchCitations(db, ownerId, runId);
    expect(cites[0]).toMatchObject({
      url: `${FIXTURE_ORIGIN}/lamp-history`,
      passage: "relit on 3 March 1898 by keeper Ada Moss",
    });
  });

  it("with no notes the brief is ungrounded", async () => {
    const runId = await newRun();
    expect(await composeBrief(runId, { incomplete: true })).toMatchObject({
      grounded: false,
      citations: 0,
    });
  });

  it("after a stop, every tool returns { stopped: true }", async () => {
    const runId = await newRun();
    await requestStop(db, ownerId, runId);
    expect(await searchStep(runId, "s", { query: "lamp" })).toEqual({
      stopped: true,
    });
    expect(
      await readPageStep(runId, "r", { url: `${FIXTURE_ORIGIN}/lamp-history` }),
    ).toEqual({
      stopped: true,
    });
    expect(await takeNoteStep(runId, "n", { pageId: "x", quote: "y" })).toEqual(
      {
        stopped: true,
      },
    );
    expect((await research(runId)).searchesUsed).toBe(0);
  });

  it("a drifted search tool can't be called mid-run (RR7)", async () => {
    const runId = await newRun();
    await db.update(tools).set({ drifted: true }).where(eq(tools.id, toolId));
    try {
      const out = await searchStep(runId, "s-drift", { query: "lamp" });
      expect(out).toMatchObject({
        failed: expect.stringMatching(/unavailable/),
      });
      expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
        "failed",
      );
    } finally {
      await db
        .update(tools)
        .set({ drifted: false })
        .where(eq(tools.id, toolId));
    }
  });

  it("a run holding a grant searches while the tool is unchanged, and not after it changes (RR7)", async () => {
    await db
      .update(tools)
      .set({ fingerprint: "fp-1" })
      .where(eq(tools.id, toolId));
    const grantRun = async () => {
      const { runId } = await createResearchRun(db, ownerId, {
        personaId,
        question: "When was the lamp relit?",
        searchToolId: toolId,
        searchGrant: "run_grant",
        grantedAt: new Date(),
        searchToolFingerprint: "fp-1",
      });
      await beginRun(runId);
      return runId;
    };
    try {
      const ok = await grantRun();
      expect(await searchStep(ok, "s-g", { query: "lamp" })).toHaveProperty(
        "results",
      );
      const changed = await grantRun();
      await db
        .update(tools)
        .set({ fingerprint: "fp-2" })
        .where(eq(tools.id, toolId));
      expect(
        await searchStep(changed, "s-g2", { query: "lamp" }),
      ).toMatchObject({ failed: expect.stringMatching(/unavailable/) });
    } finally {
      await db
        .update(tools)
        .set({ fingerprint: null })
        .where(eq(tools.id, toolId));
    }
  });

  it.each([
    ["an MCP error result", false],
    ["a JSON error in a normal result (Tavily)", true],
  ])(
    "a search the service refuses (%s) fails the run, naming the tool and source (US4-2)",
    async (_shape, asJson) => {
      // Found live (V8): a service answering a bad key with an error that contains a link
      // was read as one search result, and the run went on as if it had searched. Tavily
      // answers with isError false and a JSON body { error, status, detail, documentation }.
      const refusing = await startFakeMcpServer({
        research: {
          results: [],
          searchError:
            "Unauthorized: missing or invalid API key. Get one at https://keys.example.com/",
          searchErrorAsJson: asJson,
        },
      });
      try {
        const [source] = await db
          .insert(toolSources)
          .values({
            id: randomUUID(),
            ownerId,
            personaId,
            name: "Refusing search",
            url: refusing.url,
          })
          .returning();
        const [t] = await db
          .insert(tools)
          .values({
            id: randomUUID(),
            ownerId,
            toolSourceId: source.id,
            name: "web_search",
            kind: "read",
            permission: "auto",
            annotations: { readOnlyHint: true },
          })
          .returning();
        const { runId } = await createResearchRun(db, ownerId, {
          personaId,
          question: "When was the lamp at Cape Wren relit?",
          searchToolId: t.id,
          searchGrant: "auto",
        });
        await beginRun(runId);
        const out = await searchStep(runId, "s-refused", { query: "lamp" });
        expect(out).toMatchObject({ failed: expect.any(String) });
        const run = (await getResearchRun(db, ownerId, runId))!.run;
        expect(run.status).toBe("failed");
        expect(run.error).toContain('"web_search"');
        expect(run.error).toContain("Refusing search");
        expect(run.error).toContain("invalid API key");
        const steps = await listResearchSteps(db, ownerId, runId);
        expect(steps.map((s) => s.kind)).toEqual(["error"]);
        // Every later tool call sees the run has ended.
        expect(
          await readPageStep(runId, "r-after", {
            url: `${FIXTURE_ORIGIN}/lamp-history`,
          }),
        ).toEqual({ stopped: true });
      } finally {
        await refusing.close();
      }
    },
  );

  it("numbers steps in order", async () => {
    const runId = await newRun();
    await searchStep(runId, "s1", { query: "lamp" });
    await readPageStep(runId, "r1", { url: `${FIXTURE_ORIGIN}/keeper-log` });
    const steps = await db
      .select()
      .from(researchSteps)
      .where(eq(researchSteps.runId, runId));
    const seqs = steps.map((s) => s.seq).sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2]);
  });
});

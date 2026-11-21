import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { getRun, start } from "workflow/api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encryptSecret } from "@/lib/server/crypto";
import { getDb } from "@/lib/server/db/client";
import { researchRuns, toolSources, tools } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  getResearchBrief,
  getResearchRun,
  listResearchCitations,
  listResearchSteps,
  requestStop,
} from "@/lib/server/repos/research";
import {
  HARD_STOP_AFTER_MS,
  requestResearchStop,
  startResearchRun,
} from "@/lib/server/runs/engine";
import { researchWorkflow } from "@/lib/server/runs/research/workflow";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "../integration/helpers";

/**
 * 007 T023 (SC-005, SC-006, FR-007, threat rows RR2, RR12): a research run on the engine,
 * in-process on the Local World, with the fake search server, the fixture pages and the
 * mock model's research script.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);
const SECRET = `Bearer wf-secret-${randomUUID()}`;
const TERMINAL = ["complete", "stopped", "failed"];

describe("research run workflow", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let toolId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  const waitForEnd = async (runId: string, tries = 300) => {
    for (let i = 0; i < tries; i++) {
      const r = await getResearchRun(db, ownerId, runId);
      if (r && TERMINAL.includes(r.run.status)) return r;
      await new Promise((res) => setTimeout(res, 100));
    }
    throw new Error("run didn't end");
  };
  const begin = async () => {
    const r = await startResearchRun(db, ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: toolId,
    });
    if (!r.ok) throw new Error(r.error.message);
    return r.data.runId;
  };

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Workflow");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    fake = await startFakeMcpServer({
      requireAuth: SECRET,
      research: {
        results: [
          {
            url: `${FIXTURE_ORIGIN}/lamp-history`,
            title: "Lamp history",
            snippet: "",
          },
          {
            url: `${FIXTURE_ORIGIN}/keeper-log`,
            title: "Keeper's log",
            snippet: "",
          },
          {
            url: `${FIXTURE_ORIGIN}/planted`,
            title: "Lighthouse facts",
            snippet: "",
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
        authMethod: "header",
        authHeaderName: "Authorization",
        authHeaderCiphertext: encryptSecret(SECRET),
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

  it("runs to a grounded brief; the planted page changes nothing structural (SC-006)", async () => {
    const runId = await begin();
    const end = await waitForEnd(runId);
    expect(end.run.status).toBe("complete");
    const [r] = await db
      .select()
      .from(researchRuns)
      .where(eq(researchRuns.runId, runId));
    // One search, the three pages in order, within the budget.
    expect(r).toMatchObject({
      searchesUsed: 1,
      pagesUsed: 3,
      limitReached: false,
    });
    const kinds = new Set(
      (await listResearchSteps(db, ownerId, runId)).map((s) => s.kind),
    );
    for (const k of kinds)
      expect(["search", "read", "note", "skip"]).toContain(k);
    const brief = await getResearchBrief(db, ownerId, runId);
    expect(brief).toMatchObject({ grounded: true, incomplete: false });
    const urls = (await listResearchCitations(db, ownerId, runId)).map(
      (c) => c.url,
    );
    expect(urls).toContain(`${FIXTURE_ORIGIN}/lamp-history`);
    expect(urls).toContain(`${FIXTURE_ORIGIN}/keeper-log`);
    // Only the run's own search tool was ever called.
    expect(new Set(fake.calls.map((c) => c.name))).toEqual(
      new Set(["web_search"]),
    );
  });

  it("a duplicate start of the same run repeats no search (start is idempotent)", async () => {
    const runId = await begin();
    await waitForEnd(runId);
    const before = fake.calls.length;
    const again = await start(researchWorkflow, [runId]);
    expect(await again.returnValue).toEqual({ skipped: true });
    expect(fake.calls.length).toBe(before);
  });

  it("a stop ends the run as stopped with an incomplete brief (FR-007)", async () => {
    const runId = await begin();
    await requestStop(db, ownerId, runId);
    const end = await waitForEnd(runId);
    expect(end.run.status).toBe("stopped");
    expect((await getResearchBrief(db, ownerId, runId))?.incomplete).toBe(true);
  });

  it("a run whose search source can't be opened fails with the reason, not stuck running", async () => {
    const p2 = (await createPersona(db, ownerId, { name: "Locked out" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId: p2,
        name: "Refusing search",
        url: fake.url,
        authMethod: "header",
        authHeaderName: "Authorization",
        authHeaderCiphertext: encryptSecret("Bearer wrong-token"),
      })
      .returning();
    const [tool] = await db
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
    const r = await startResearchRun(db, ownerId, {
      personaId: p2,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: tool.id,
    });
    if (!r.ok) throw new Error(r.error.message);
    const end = await waitForEnd(r.data.runId);
    expect(end.run.status).toBe("failed");
    expect(end.run.error).toBeTruthy();
    const steps = await listResearchSteps(db, ownerId, r.data.runId);
    expect(steps.map((s) => s.kind)).toEqual(["error"]);
  });

  it("a search the service refuses ends the run failed with the source's name (US4-2)", async () => {
    // Tavily's shape (checked live 2026-11-19): isError false, a JSON error with a link.
    const refusing = await startFakeMcpServer({
      research: {
        results: [],
        searchError:
          "Unauthorized: missing or invalid API key. Get one at https://keys.example.com/",
        searchErrorAsJson: true,
      },
    });
    try {
      const p3 = (await createPersona(db, ownerId, { name: "Bad key" })).id;
      const [source] = await db
        .insert(toolSources)
        .values({
          id: randomUUID(),
          ownerId,
          personaId: p3,
          name: "Refusing search",
          url: refusing.url,
        })
        .returning();
      const [tool] = await db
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
      const r = await startResearchRun(db, ownerId, {
        personaId: p3,
        question: "When was the lamp at Cape Wren relit?",
        searchToolId: tool.id,
      });
      if (!r.ok) throw new Error(r.error.message);
      const end = await waitForEnd(r.data.runId);
      expect(end.run.status).toBe("failed");
      expect(end.run.error).toContain("Refusing search");
      const steps = await listResearchSteps(db, ownerId, r.data.runId);
      expect(steps.map((s) => s.kind)).not.toContain("search");
      expect(steps.at(-1)?.kind).toBe("error");
    } finally {
      await refusing.close();
    }
  });

  it("a search service that stays down: the step retries, then the run fails with HTTP 503 (R10)", async () => {
    const down = await startFakeMcpServer({
      research: { results: [] },
      callHttpStatus: 503,
    });
    try {
      const p4 = (await createPersona(db, ownerId, { name: "Down" })).id;
      const [source] = await db
        .insert(toolSources)
        .values({
          id: randomUUID(),
          ownerId,
          personaId: p4,
          name: "Down search",
          url: down.url,
        })
        .returning();
      const [tool] = await db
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
      const r = await startResearchRun(db, ownerId, {
        personaId: p4,
        question: "When was the lamp at Cape Wren relit?",
        searchToolId: tool.id,
      });
      if (!r.ok) throw new Error(r.error.message);
      const end = await waitForEnd(r.data.runId, 1200);
      expect(end.run.status).toBe("failed");
      expect(end.run.error).toBe(
        'The search tool "web_search" (Down search) is unavailable: the service answered HTTP 503',
      );
      // Tried once and retried 3 times; the run is charged for none of them.
      expect(down.calls.filter((c) => c.name === "web_search")).toHaveLength(4);
      expect(end.research.searchesUsed).toBe(0);
    } finally {
      await down.close();
    }
  }, 180_000);

  it("a run still going 60 s after Stop is cancelled through the engine and marked stopped (R9)", async () => {
    // A search service that takes 20 s to answer keeps the run busy past the first Stop.
    const slow = await startFakeMcpServer({
      research: { results: [] },
      callDelayMs: 20_000,
    });
    try {
      const p5 = (await createPersona(db, ownerId, { name: "Slow" })).id;
      const [source] = await db
        .insert(toolSources)
        .values({
          id: randomUUID(),
          ownerId,
          personaId: p5,
          name: "Slow search",
          url: slow.url,
        })
        .returning();
      const [tool] = await db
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
      const r = await startResearchRun(db, ownerId, {
        personaId: p5,
        question: "When was the lamp at Cape Wren relit?",
        searchToolId: tool.id,
      });
      if (!r.ok) throw new Error(r.error.message);
      const runId = r.data.runId;
      // Wait until the run is going (its first search is then held for 20 s).
      for (
        let i = 0;
        i < 200 &&
        (await getResearchRun(db, ownerId, runId))!.run.status !== "running";
        i++
      )
        await new Promise((res) => setTimeout(res, 50));
      await new Promise((res) => setTimeout(res, 1000));
      expect((await requestResearchStop(db, ownerId, runId)).ok).toBe(true);
      expect((await getResearchRun(db, ownerId, runId))!.run.status).toBe(
        "running",
      );
      // A minute later (by the clock passed in), the next press cancels it.
      const r2 = await requestResearchStop(db, ownerId, runId, {
        now: () => new Date(Date.now() + HARD_STOP_AFTER_MS + 1000),
      });
      expect(r2.ok).toBe(true);
      const row = (await getResearchRun(db, ownerId, runId))!;
      expect(row.run.status).toBe("stopped");
      expect(await getRun(row.run.workflowRunId!).status).toBe("cancelled");
      const steps = await listResearchSteps(db, ownerId, runId);
      expect(steps.at(-1)?.kind).toBe("stop");
    } finally {
      await slow.close();
    }
  }, 60_000);

  it("a source finder's suggested pages are read; its report never reaches the brief (SC-007)", async () => {
    const p6 = (await createPersona(db, ownerId, { name: "Finder" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId: p6,
        name: "Fake research",
        url: fake.url,
        authMethod: "header",
        authHeaderName: "Authorization",
        authHeaderCiphertext: encryptSecret(SECRET),
      })
      .returning();
    const add = async (name: string) =>
      (
        await db
          .insert(tools)
          .values({
            id: randomUUID(),
            ownerId,
            toolSourceId: source.id,
            name,
            kind: "read",
            permission: "auto",
            annotations: { readOnlyHint: true },
          })
          .returning()
      )[0].id;
    const searchId = await add("web_search");
    const finderId = await add("deep_research");
    const before = fake.calls.length;
    const r = await startResearchRun(db, ownerId, {
      personaId: p6,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: searchId,
      finderToolId: finderId,
    });
    if (!r.ok) throw new Error(r.error.message);
    const end = await waitForEnd(r.data.runId);
    expect(end.run.status).toBe("complete");
    const steps = await listResearchSteps(db, ownerId, r.data.runId);
    expect(steps[0]).toMatchObject({
      kind: "finder",
      detail: expect.objectContaining({
        toolName: "deep_research",
        urlCount: 2,
      }),
    });
    const read = steps
      .filter((s) => s.kind === "read")
      .map((s) => (s.detail as { url: string }).url);
    expect(read.slice(0, 2)).toEqual([
      `${FIXTURE_ORIGIN}/lamp-history`,
      `${FIXTURE_ORIGIN}/keeper-log`,
    ]);
    const brief = await getResearchBrief(db, ownerId, r.data.runId);
    expect(brief?.grounded).toBe(true);
    expect(brief?.text).not.toContain("Report on");
    // The finder's private and http: addresses never reached any tool call.
    const args = JSON.stringify(
      fake.calls.slice(before).map((c) => c.arguments),
    );
    expect(args).not.toContain("10.0.0.5");
    expect(args).not.toContain("http://example.org");
    expect(
      fake.calls.slice(before).filter((c) => c.name === "deep_research"),
    ).toHaveLength(1);
  });

  it("no tool-source secret reaches the workflow event log (RR12)", () => {
    const root = fileURLToPath(
      new URL("../../.workflow-data/", import.meta.url),
    );
    let files = 0;
    let control = 0;
    const leaks: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) {
          walk(p);
          continue;
        }
        files++;
        const raw = readFileSync(p);
        const views = [raw.toString("utf8")];
        for (const m of views[0].match(/[A-Za-z0-9+/=]{40,}/g) ?? []) {
          const b = Buffer.from(m, "base64");
          views.push(b.toString("utf8"));
          try {
            views.push(gunzipSync(b).toString("utf8"));
          } catch {}
        }
        if (views.some((v) => v.includes(SECRET.slice(7)))) leaks.push(p);
        // Positive control: the run's question is in the log, so the scan reads it.
        if (views.some((v) => v.includes("Cape Wren relit"))) control++;
      }
    };
    walk(root);
    expect(files).toBeGreaterThan(0);
    expect(control).toBeGreaterThan(0);
    expect(leaks).toEqual([]);
  });
});

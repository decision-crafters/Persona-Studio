import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  researchPages,
  researchRuns,
  runs,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  listResearchSteps,
} from "@/lib/server/repos/research";
import {
  beginRun,
  readPageStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import { listReaderTools, startResearchRun } from "@/lib/server/runs/engine";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T066, T067 (US5, FR-015, research R14): an optional fallback reader reads a page the
 * built-in reader couldn't, under the same page claim; its text is stored and verified
 * like any page. A refused address never reaches it; without one, the page stays skipped.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

/** A page the built-in reader can't read (no such fixture) but the reader tool can. */
const HARD = `${FIXTURE_ORIGIN}/official-site`;
const HARD_TEXT =
  "Official notice. The Cape Wren light was first lit in 1866 and automated in 1979.";

describe("research fallback reader", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  let personaId: string;
  const ids: Record<string, string> = {};

  const run = async (readerToolId: string | null) => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId,
      question: "When was the Cape Wren light first lit?",
      searchToolId: ids.web_search,
      searchGrant: "auto",
      readerToolId,
    });
    await beginRun(runId);
    return runId;
  };
  const scrapeCalls = () => fake.calls.filter((c) => c.name === "scrape");
  const pagesUsed = async (runId: string) =>
    (
      await db
        .select({ n: researchRuns.pagesUsed })
        .from(researchRuns)
        .where(eq(researchRuns.runId, runId))
    )[0].n;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Reader");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    fake = await startFakeMcpServer({
      research: { results: [], scrapeText: { [HARD]: HARD_TEXT } },
    });
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId,
        personaId,
        name: "Fake research",
        url: fake.url,
      })
      .returning();
    for (const [name, kind, permission] of [
      ["web_search", "read", "auto"],
      ["scrape", "read", "auto"],
      ["deep_research", "read", "auto"],
      ["write_note", "write", "approval"],
      // As every enabled tool is today: it asks for a card, so it needs the reader grant.
      ["firecrawl_scrape", "read", "approval"],
    ] as const)
      ids[name] = (
        await db
          .insert(tools)
          .values({
            id: randomUUID(),
            ownerId,
            toolSourceId: source.id,
            name,
            kind,
            permission,
            annotations: kind === "read" ? { readOnlyHint: true } : {},
            fingerprint: `fp-${name}`,
          })
          .returning()
      )[0].id;
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    await fake.close();
  });

  it("offers page readers that aren't write tools, saying which need the grant", async () => {
    const options = await listReaderTools(db, ownerId, personaId);
    expect(options.map((o) => [o.toolName, o.needsGrant])).toEqual([
      ["firecrawl_scrape", true],
      ["scrape", false],
    ]);
  });

  it("a granted reader is used while unchanged, and not after its definition changes (RR7)", async () => {
    const granted = async () => {
      const { runId } = await createResearchRun(db, ownerId, {
        personaId,
        question: "When was the Cape Wren light first lit?",
        searchToolId: ids.web_search,
        searchGrant: "auto",
        readerToolId: ids.firecrawl_scrape,
        readerToolFingerprint: "fp-firecrawl_scrape",
      });
      await beginRun(runId);
      return runId;
    };
    const calls = () =>
      fake.calls.filter((c) => c.name === "firecrawl_scrape").length;
    const before = calls();
    await readPageStep(await granted(), "r1", { url: HARD });
    expect(calls() - before).toBe(1);
    await db
      .update(tools)
      .set({ fingerprint: "fp-changed" })
      .where(eq(tools.id, ids.firecrawl_scrape));
    try {
      expect(
        await readPageStep(await granted(), "r1", { url: HARD }),
      ).toMatchObject({
        skipped: true,
        reason: "couldn't read the page (the reader tool is unavailable)",
      });
      expect(calls() - before).toBe(1);
    } finally {
      await db
        .update(tools)
        .set({ fingerprint: "fp-firecrawl_scrape" })
        .where(eq(tools.id, ids.firecrawl_scrape));
    }
  });

  it("reads a page the built-in reader skipped, under the same page claim", async () => {
    const runId = await run(ids.scrape);
    const before = scrapeCalls().length;
    const r = await readPageStep(runId, "r1", { url: HARD });
    expect(r).toMatchObject({ pageId: expect.any(String) });
    if (!("pageId" in r)) return;
    expect(r.text).toContain("first lit in 1866");
    expect(scrapeCalls().length - before).toBe(1);
    expect(scrapeCalls().at(-1)!.arguments).toEqual({ url: HARD });
    expect(await pagesUsed(runId)).toBe(1);
    const [page] = await db
      .select()
      .from(researchPages)
      .where(eq(researchPages.id, r.pageId));
    expect(page.fetchedVia).toBe("reader_tool");
    const steps = await listResearchSteps(db, ownerId, runId);
    expect(steps.at(-1)).toMatchObject({
      kind: "read",
      detail: expect.objectContaining({ via: "reader_tool" }),
    });
    // Its quotes are verified like any page's.
    expect(
      await takeNoteStep(runId, "n-bad", {
        pageId: r.pageId,
        quote: "first lit in 1900",
      }),
    ).toEqual({ rejected: "quote not found in page" });
    expect(
      await takeNoteStep(runId, "n-ok", {
        pageId: r.pageId,
        quote: "first lit in 1866",
      }),
    ).toHaveProperty("noteId");
  });

  it("a page the built-in reader can read never goes to the reader", async () => {
    const runId = await run(ids.scrape);
    const before = scrapeCalls().length;
    const r = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/lamp-history`,
    });
    expect(r).toHaveProperty("pageId");
    expect(scrapeCalls().length).toBe(before);
  });

  it("a refused address never reaches the reader", async () => {
    const runId = await run(ids.scrape);
    const before = scrapeCalls().length;
    for (const url of ["https://10.0.0.5/admin", "http://example.org/plain"])
      expect(await readPageStep(runId, url, { url })).toMatchObject({
        skipped: true,
      });
    expect(scrapeCalls().length).toBe(before);
  });

  it("a page the reader can't read either stays skipped, charged once", async () => {
    const runId = await run(ids.scrape);
    const r = await readPageStep(runId, "r1", {
      url: `${FIXTURE_ORIGIN}/nowhere`,
    });
    expect(r).toMatchObject({ skipped: true });
    expect(await pagesUsed(runId)).toBe(1);
  });

  it("without a reader the page stays skipped", async () => {
    const runId = await run(null);
    const before = scrapeCalls().length;
    expect(await readPageStep(runId, "r1", { url: HARD })).toMatchObject({
      skipped: true,
      reason: "couldn't read the page",
    });
    expect(scrapeCalls().length).toBe(before);
  });

  it("startResearchRun accepts only one of the persona's page readers", async () => {
    // One active run per persona: end the runs the other cases left running.
    await db
      .update(runs)
      .set({ status: "complete" })
      .where(eq(runs.personaId, personaId));
    const start = async (readerToolId?: string) =>
      startResearchRun(
        db,
        ownerId,
        {
          personaId,
          question: "When was the Cape Wren light first lit?",
          searchToolId: ids.web_search,
          readerToolId,
        },
        { start: async () => ({ runId: `wrun-${randomUUID()}` }) },
      );
    for (const bad of [ids.write_note, ids.deep_research, "nope"])
      expect(await start(bad)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
    // A reader that needs the grant: refused without the owner's consent.
    expect(await start(ids.firecrawl_scrape)).toMatchObject({
      ok: false,
      error: { code: "invalid_input", issues: { reason: "needs_grant" } },
    });
    // With the review literal off (as before #154's review), it was refused outright.
    expect(
      await startResearchRun(
        db,
        ownerId,
        {
          personaId,
          question: "When was the Cape Wren light first lit?",
          searchToolId: ids.web_search,
          readerToolId: ids.firecrawl_scrape,
          readerGrant: true,
        },
        { readerReviewed: false, start: async () => ({ runId: "x" }) },
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "conflict", issues: { reason: "grant_not_reviewed" } },
    });
    const ok = await start(ids.scrape);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const [row] = await db
      .select({ reader: researchRuns.readerToolId })
      .from(researchRuns)
      .where(eq(researchRuns.runId, ok.data.runId));
    expect(row.reader).toBe(ids.scrape);
  });

  it("with the review passed, a reader that needs the grant needs the owner's consent, and its definition is kept", async () => {
    await db
      .update(runs)
      .set({ status: "complete" })
      .where(eq(runs.personaId, personaId));
    const start = (readerGrant?: boolean) =>
      startResearchRun(
        db,
        ownerId,
        {
          personaId,
          question: "When was the Cape Wren light first lit?",
          searchToolId: ids.web_search,
          readerToolId: ids.firecrawl_scrape,
          readerGrant,
        },
        {
          readerReviewed: true,
          start: async () => ({ runId: `wrun-${randomUUID()}` }),
        },
      );
    expect(await start()).toMatchObject({
      ok: false,
      error: { code: "invalid_input", issues: { reason: "needs_grant" } },
    });
    const ok = await start(true);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const [row] = await db
      .select({
        reader: researchRuns.readerToolId,
        fp: researchRuns.readerToolFingerprint,
      })
      .from(researchRuns)
      .where(eq(researchRuns.runId, ok.data.runId));
    expect(row).toEqual({
      reader: ids.firecrawl_scrape,
      fp: "fp-firecrawl_scrape",
    });
  });
});

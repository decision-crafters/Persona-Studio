import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  knowledgeSources,
  researchPages,
  researchSteps,
  sourceProposals,
  toolSources,
  tools,
} from "@/lib/server/db/schema";
import {
  getBlobStore,
  memoryBlobStore,
  setBlobStoreForTests,
} from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  getResearchRun,
  listSourceProposals,
} from "@/lib/server/repos/research";
import {
  beginRun,
  composeBrief,
  finishRun,
  readPageStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import {
  deleteResearchRun,
  listResearchRuns,
} from "@/lib/server/runs/research/history";
import { decideSourceProposal } from "@/lib/server/runs/research/proposals";
import { deletePersona } from "@/lib/server/persona-delete";
import { getResearchRunView } from "@/lib/server/runs/research/view";
import { ok } from "@/lib/server/actions/result";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/** 007 T046 (US3, FR-011): the research list, deleting a run, and deleting a persona. */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

describe("research history and deletion", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  /** A persona with the fake search tool. */
  const scout = async (name = "Scout") => {
    const personaId = (await createPersona(db, ownerId, { name })).id;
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
    return { personaId, toolId: tool.id };
  };

  /** A run citing both fixture pages; `finish` false leaves it running. */
  const run = async (
    p: { personaId: string; toolId: string },
    question: string,
    finish = true,
  ) => {
    const { runId } = await createResearchRun(db, ownerId, {
      personaId: p.personaId,
      question,
      searchToolId: p.toolId,
      searchGrant: "auto",
    });
    await beginRun(runId);
    if (!finish) return runId;
    for (const [i, path, quote] of [
      [1, "lamp-history", "relit on 3 March 1898 by keeper Ada Moss"],
      [2, "keeper-log", "3 March"],
    ] as const) {
      const page = await readPageStep(runId, `r${i}`, {
        url: `${FIXTURE_ORIGIN}/${path}`,
      });
      if (!("pageId" in page)) throw new Error(`no page ${path}`);
      await takeNoteStep(runId, `n${i}`, { pageId: page.pageId, quote });
    }
    await composeBrief(runId, { incomplete: false });
    await finishRun(runId, "complete");
    return runId;
  };

  const snapshotPaths = async (runId: string) =>
    (
      await db
        .select({ path: researchPages.snapshotBlobPath })
        .from(researchPages)
        .where(eq(researchPages.runId, runId))
    ).map((r) => r.path);

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research History");
    fake = await startFakeMcpServer({ research: { results: [] } });
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    await fake.close();
  });

  it("lists a persona's runs newest first, with status and source count", async () => {
    const p = await scout();
    const first = await run(p, "When was the lamp relit?");
    const second = await run(p, "Who was the keeper?", false);
    const r = await listResearchRuns(db, ownerId, { personaId: p.personaId });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.runs.map((x) => x.id)).toEqual([second, first]);
    expect(r.data.runs[0]).toMatchObject({
      question: "Who was the keeper?",
      status: "running",
      sourceCount: 0,
    });
    expect(r.data.runs[1]).toMatchObject({
      question: "When was the lamp relit?",
      status: "complete",
      sourceCount: 2,
    });
    expect(typeof r.data.runs[1].createdAt).toBe("string");
  });

  it("another owner sees no runs, and an unknown persona is not found", async () => {
    const p = await scout();
    await run(p, "When was the lamp relit?");
    const other = await seedUser("Someone else");
    expect(
      await listResearchRuns(db, other, { personaId: p.personaId }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("refuses to delete a running run", async () => {
    const p = await scout();
    const runId = await run(p, "Still going?", false);
    expect(
      await deleteResearchRun(db, ownerId, { runId, confirm: true }),
    ).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await getResearchRun(db, ownerId, runId)).not.toBeNull();
  });

  it("needs confirm: true", async () => {
    const p = await scout();
    const runId = await run(p, "When was the lamp relit?");
    expect(
      await deleteResearchRun(db, ownerId, { runId, confirm: false }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await getResearchRun(db, ownerId, runId)).not.toBeNull();
  });

  it("deletes the run's rows and snapshots; an approved source stays in knowledge", async () => {
    const p = await scout();
    const runId = await run(p, "When was the lamp relit?");
    const paths = await snapshotPaths(runId);
    expect(paths).toHaveLength(2);
    for (const path of paths)
      expect(await getBlobStore().get(path)).not.toBeNull();
    const [a] = await listSourceProposals(db, ownerId, runId);
    const approved = await decideSourceProposal(
      db,
      ownerId,
      { proposalId: a.id, decision: "approve" },
      {
        reviewed: true,
        addUrl: async (d, owner, raw) => {
          const { personaId, url } = raw as { personaId: string; url: string };
          const id = randomUUID();
          await d.insert(knowledgeSources).values({
            id,
            ownerId: owner,
            personaId,
            kind: "url",
            title: url,
            url,
          });
          return ok({ sourceId: id, status: "queued" as const });
        },
      },
    );
    if (!approved.ok) throw new Error(approved.error.message);

    expect(
      await deleteResearchRun(db, ownerId, { runId, confirm: true }),
    ).toEqual({ ok: true, data: { runId } });
    expect(await getResearchRun(db, ownerId, runId)).toBeNull();
    expect(
      await db
        .select()
        .from(researchSteps)
        .where(eq(researchSteps.runId, runId)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(sourceProposals)
        .where(eq(sourceProposals.runId, runId)),
    ).toEqual([]);
    for (const path of paths) expect(await getBlobStore().get(path)).toBeNull();
    const [kept] = await db
      .select()
      .from(knowledgeSources)
      .where(eq(knowledgeSources.id, approved.data.knowledgeSourceId!));
    expect(kept).toMatchObject({ url: a.url });
    // Deleting again: not found.
    expect(
      await deleteResearchRun(db, ownerId, { runId, confirm: true }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("another owner can't delete a run", async () => {
    const p = await scout();
    const runId = await run(p, "When was the lamp relit?");
    const other = await seedUser("Intruder");
    expect(
      await deleteResearchRun(db, other, { runId, confirm: true }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await getResearchRun(db, ownerId, runId)).not.toBeNull();
  });

  it("another owner can't open a run (RR6)", async () => {
    const p = await scout();
    const runId = await run(p, "When was the lamp relit?");
    const other = await seedUser("Snoop");
    expect(await getResearchRunView(db, other, runId)).toBeNull();
    expect(await getResearchRunView(db, ownerId, runId)).not.toBeNull();
  });

  it("deleting a persona removes its research snapshots too (US3-2)", async () => {
    const p = await scout("Leaving");
    const runId = await run(p, "When was the lamp relit?");
    const paths = await snapshotPaths(runId);
    expect(paths.length).toBeGreaterThan(0);
    expect(await deletePersona(db, ownerId, p.personaId)).toBe(true);
    for (const path of paths) expect(await getBlobStore().get(path)).toBeNull();
  });
});

import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { toolSources, tools } from "@/lib/server/db/schema";
import { createPersona } from "@/lib/server/repos/personas";
import * as repo from "@/lib/server/repos/research";
import { claimPage, claimSearch } from "@/lib/server/runs/budget";
import { seedUser } from "./helpers";

/**
 * 007 T009 (FR-012, 001 FR-029a): every research repo method filters by owner. Another
 * owner's run id resolves to nothing, and a run is listed only under its own persona.
 */
describe("research scoping", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let owner: string;
  let intruder: string;
  let personaId: string;
  let otherPersonaId: string;
  let runId: string;
  let pageId: string;

  beforeAll(async () => {
    db = await getDb();
    owner = await seedUser("Research Owner");
    intruder = await seedUser("Research Intruder");
    personaId = (await createPersona(db, owner, { name: "Scout" })).id;
    otherPersonaId = (await createPersona(db, owner, { name: "Other" })).id;
    const [source] = await db
      .insert(toolSources)
      .values({
        id: randomUUID(),
        ownerId: owner,
        personaId,
        name: "Search",
        url: "https://mcp.example/mcp",
      })
      .returning();
    const [tool] = await db
      .insert(tools)
      .values({
        id: randomUUID(),
        ownerId: owner,
        toolSourceId: source.id,
        name: "web_search",
        kind: "read",
        permission: "auto",
      })
      .returning();
    ({ runId } = await repo.createResearchRun(db, owner, {
      personaId,
      question: "Who keeps the lamp?",
      searchToolId: tool.id,
      searchGrant: "auto",
    }));
    await repo.setRunStatus(db, owner, runId, ["queued"], "running");
    pageId = (
      await repo.insertResearchPage(db, owner, {
        runId,
        url: "https://example.org/p",
        title: "P",
        snapshotBlobPath: "research/p.txt",
        snapshotBytes: 1,
      })
    ).id;
    await repo.upsertResearchStep(db, owner, {
      id: `${runId}:s1`,
      runId,
      kind: "search",
      detail: { query: "q", resultCount: 1 },
    });
  });

  it("another owner can't read the run or anything in it", async () => {
    expect(await repo.getResearchRun(db, intruder, runId)).toBeNull();
    expect(await repo.listResearchRuns(db, intruder, personaId)).toEqual([]);
    expect(await repo.listResearchSteps(db, intruder, runId)).toEqual([]);
    expect(await repo.listResearchPages(db, intruder, runId)).toEqual([]);
    expect(await repo.getResearchPage(db, intruder, pageId)).toBeNull();
    expect(await repo.listResearchNotes(db, intruder, runId)).toEqual([]);
    expect(await repo.getResearchBrief(db, intruder, runId)).toBeNull();
    expect(await repo.listResearchCitations(db, intruder, runId)).toEqual([]);
    expect(await repo.listSourceProposals(db, intruder, runId)).toEqual([]);
  });

  it("another owner can't change the run, claim budget, or delete it", async () => {
    expect(
      await repo.setRunStatus(db, intruder, runId, ["running"], "stopped"),
    ).toBe(false);
    expect(await repo.requestStop(db, intruder, runId)).toBe(false);
    expect(await claimSearch(db, intruder, runId)).toEqual({ ok: false });
    expect(await claimPage(db, intruder, runId)).toEqual({ ok: false });
    await expect(
      repo.insertResearchPage(db, intruder, {
        runId,
        url: "https://example.org/x",
        title: "X",
        snapshotBlobPath: "research/x.txt",
        snapshotBytes: 1,
      }),
    ).rejects.toThrow();
    expect(await repo.deleteResearchRun(db, intruder, runId)).toBeNull();
    expect(await repo.getResearchRun(db, owner, runId)).not.toBeNull();
  });

  it("a run is listed only under its own persona", async () => {
    expect(
      (await repo.listResearchRuns(db, owner, personaId)).map((r) => r.id),
    ).toEqual([runId]);
    expect(await repo.listResearchRuns(db, owner, otherPersonaId)).toEqual([]);
  });

  it("the owner can delete the run; it returns where its snapshots live", async () => {
    const deleted = await repo.deleteResearchRun(db, owner, runId);
    expect(deleted).toEqual({
      personaId,
      blobPrefix: `research/${owner}/${personaId}/${runId}/`,
      snapshotPaths: ["research/p.txt"],
    });
    expect(await repo.getResearchRun(db, owner, runId)).toBeNull();
  });
});

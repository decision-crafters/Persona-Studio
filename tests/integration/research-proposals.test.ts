import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { knowledgeSources, toolSources, tools } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createResearchRun,
  listSourceProposals,
} from "@/lib/server/repos/research";
import {
  beginRun,
  composeBrief,
  readPageStep,
  takeNoteStep,
} from "@/lib/server/runs/research/steps";
import { decideSourceProposal } from "@/lib/server/runs/research/proposals";
import * as researchActions from "@/lib/server/actions/research";
import { addUrlSource } from "@/lib/server/knowledge-service";
import { ok } from "@/lib/server/actions/result";
import { FIXTURE_ORIGIN } from "@/lib/server/runs/research/test-fetcher";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 007 T041 (US2, FR-008, SC-003; research R12): a finished brief proposes each cited page
 * as a knowledge source; the owner approves or rejects them one at a time.
 */
process.env.AI_PROVIDER = "mock";
process.env.ALLOW_LOOPBACK_TOOL_SOURCES = "1";
process.env.RESEARCH_FIXTURE_DIR = fileURLToPath(
  new URL("../fixtures/research/", import.meta.url),
);

describe("research source proposals", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let toolId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;

  /** A fake addUrlSource that inserts a knowledge row without fetching (no DNS in tests). */
  const addUrl: typeof addUrlSource = async (d, owner, raw) => {
    const { personaId: p, url } = raw as { personaId: string; url: string };
    const id = randomUUID();
    await d.insert(knowledgeSources).values({
      id,
      ownerId: owner,
      personaId: p,
      kind: "url",
      title: url,
      url,
    });
    return ok({ sourceId: id, status: "queued" as const });
  };

  /**
   * A finished run citing both fixture pages, on a fresh persona unless one is given (an
   * approval adds to that persona's knowledge, which changes the next run's proposals).
   */
  const briefRun = async (forPersona?: string) => {
    forPersona ??= (await createPersona(db, ownerId, { name: "Scout" })).id;
    const { runId } = await createResearchRun(db, ownerId, {
      personaId: forPersona,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId: toolId,
      searchGrant: "auto",
    });
    await beginRun(runId);
    for (const [i, path, quote] of [
      [1, "lamp-history", "relit on 3 March 1898 by keeper Ada Moss"],
      [2, "keeper-log", "3 March"],
    ] as const) {
      const page = await readPageStep(runId, `r${i}`, {
        url: `${FIXTURE_ORIGIN}/${path}`,
      });
      if (!("pageId" in page)) throw new Error(`no page ${path}`);
      const note = await takeNoteStep(runId, `n${i}`, {
        pageId: page.pageId,
        quote,
      });
      if (!("noteId" in note)) throw new Error(`note rejected on ${path}`);
    }
    await composeBrief(runId, { incomplete: false });
    return runId;
  };

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser("Research Proposals");
    personaId = (await createPersona(db, ownerId, { name: "Scout" })).id;
    fake = await startFakeMcpServer({ research: { results: [] } });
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

  it("composeBrief proposes each cited page once, and a second brief adds none", async () => {
    const runId = await briefRun();
    const first = await listSourceProposals(db, ownerId, runId);
    expect(first.map((p) => [p.url, p.status]).sort()).toEqual([
      [`${FIXTURE_ORIGIN}/keeper-log`, "proposed"],
      [`${FIXTURE_ORIGIN}/lamp-history`, "proposed"],
    ]);
    await composeBrief(runId, { incomplete: false });
    expect(await listSourceProposals(db, ownerId, runId)).toHaveLength(2);
  });

  it("a page already in the persona's knowledge is proposed as already_in_knowledge and can't be approved", async () => {
    const p = (await createPersona(db, ownerId, { name: "Knows it" })).id;
    await db.insert(knowledgeSources).values({
      id: randomUUID(),
      ownerId,
      personaId: p,
      kind: "url",
      title: "Lamp history",
      // The same page, written differently: normalization matches them (research R12).
      url: `${FIXTURE_ORIGIN}/lamp-history?utm_source=x#top`,
    });
    const runId = await briefRun(p);
    const props = await listSourceProposals(db, ownerId, runId);
    const known = props.find((x) => x.url.endsWith("/lamp-history"))!;
    expect(known.status).toBe("already_in_knowledge");
    expect(props.find((x) => x.url.endsWith("/keeper-log"))!.status).toBe(
      "proposed",
    );
    const r = await decideSourceProposal(
      db,
      ownerId,
      { proposalId: known.id, decision: "approve" },
      { reviewed: true, addUrl },
    );
    expect(r).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
  });

  it("a deleted knowledge source doesn't count as already in knowledge", async () => {
    const p = (await createPersona(db, ownerId, { name: "Forgot it" })).id;
    await db.insert(knowledgeSources).values({
      id: randomUUID(),
      ownerId,
      personaId: p,
      kind: "url",
      title: "Lamp history",
      url: `${FIXTURE_ORIGIN}/lamp-history`,
      status: "deleted",
    });
    const runId = await briefRun(p);
    const props = await listSourceProposals(db, ownerId, runId);
    expect(props.every((x) => x.status === "proposed")).toBe(true);
  });

  it("approving adds exactly that page to knowledge; the other stays proposed", async () => {
    const runId = await briefRun();
    const [a, b] = await listSourceProposals(db, ownerId, runId);
    const r = await decideSourceProposal(
      db,
      ownerId,
      { proposalId: a.id, decision: "approve" },
      { reviewed: true, addUrl },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      proposalId: a.id,
      status: "approved",
      knowledgeSourceId: expect.any(String),
    });
    const [ks] = await db
      .select()
      .from(knowledgeSources)
      .where(eq(knowledgeSources.id, r.data.knowledgeSourceId!));
    expect(ks).toMatchObject({ personaId: a.personaId, url: a.url });
    const after = await listSourceProposals(db, ownerId, runId);
    expect(after.find((x) => x.id === a.id)).toMatchObject({
      status: "approved",
      knowledgeSourceId: ks.id,
    });
    expect(after.find((x) => x.id === b.id)!.status).toBe("proposed");
  });

  it("two concurrent approvals create exactly one knowledge source (SC-003)", async () => {
    const runId = await briefRun();
    const [a] = await listSourceProposals(db, ownerId, runId);
    let added = 0;
    const counting: typeof addUrlSource = async (...args) => {
      added++;
      return addUrl(...args);
    };
    const results = await Promise.all(
      [0, 1, 2].map(() =>
        decideSourceProposal(
          db,
          ownerId,
          { proposalId: a.id, decision: "approve" },
          { reviewed: true, addUrl: counting },
        ),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(
      results.filter((r) => !r.ok && r.error.code === "conflict"),
    ).toHaveLength(2);
    expect(added).toBe(1);
  });

  it("an addUrlSource error is returned unchanged and the proposal stays proposed", async () => {
    const runId = await briefRun();
    const [a] = await listSourceProposals(db, ownerId, runId);
    const refused = await addUrlSource(db, ownerId, {
      personaId: a.personaId,
      url: "https://docs.google.com/document/d/x",
    });
    expect(refused.ok).toBe(false);
    const r = await decideSourceProposal(
      db,
      ownerId,
      { proposalId: a.id, decision: "approve" },
      { reviewed: true, addUrl: async () => refused },
    );
    expect(r).toEqual(refused);
    const [again] = (await listSourceProposals(db, ownerId, runId)).filter(
      (x) => x.id === a.id,
    );
    expect(again).toMatchObject({
      status: "proposed",
      knowledgeSourceId: null,
    });
    // It can still be approved afterwards.
    const ok2 = await decideSourceProposal(
      db,
      ownerId,
      { proposalId: a.id, decision: "approve" },
      { reviewed: true, addUrl },
    );
    expect(ok2.ok).toBe(true);
  });

  it("reject is terminal: it can't be approved later, and a new brief doesn't re-propose it", async () => {
    const runId = await briefRun();
    const [a] = await listSourceProposals(db, ownerId, runId);
    const r = await decideSourceProposal(
      db,
      ownerId,
      { proposalId: a.id, decision: "reject" },
      { reviewed: true, addUrl },
    );
    expect(r).toMatchObject({ ok: true, data: { status: "rejected" } });
    expect(
      await decideSourceProposal(
        db,
        ownerId,
        { proposalId: a.id, decision: "approve" },
        { reviewed: true, addUrl },
      ),
    ).toMatchObject({ ok: false, error: { code: "conflict" } });
    await composeBrief(runId, { incomplete: false });
    const after = await listSourceProposals(db, ownerId, runId);
    expect(after.find((x) => x.id === a.id)!.status).toBe("rejected");
    expect(after).toHaveLength(2);
  });

  it("while the review gate is off, approving is refused and nothing is added; rejecting works", async () => {
    const runId = await briefRun();
    const [a, b] = await listSourceProposals(db, ownerId, runId);
    let added = 0;
    const r = await decideSourceProposal(
      db,
      ownerId,
      { proposalId: a.id, decision: "approve" },
      {
        reviewed: false,
        addUrl: async (...args) => {
          added++;
          return addUrl(...args);
        },
      },
    );
    expect(r).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(added).toBe(0);
    expect(
      (await listSourceProposals(db, ownerId, runId)).find(
        (x) => x.id === a.id,
      )!.status,
    ).toBe("proposed");
    expect(
      await decideSourceProposal(
        db,
        ownerId,
        { proposalId: b.id, decision: "reject" },
        { reviewed: false, addUrl },
      ),
    ).toMatchObject({ ok: true, data: { status: "rejected" } });
  });

  it("another owner's proposal is not found", async () => {
    const runId = await briefRun();
    const [a] = await listSourceProposals(db, ownerId, runId);
    const other = await seedUser("Someone else");
    expect(
      await decideSourceProposal(
        db,
        other,
        { proposalId: a.id, decision: "reject" },
        { reviewed: true, addUrl },
      ),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("no bulk action exists (FR-008)", () => {
    const names = Object.keys(researchActions);
    expect(names).toContain("decideSourceProposal");
    expect(names.filter((n) => /all|bulk|many/i.test(n))).toEqual([]);
  });
});

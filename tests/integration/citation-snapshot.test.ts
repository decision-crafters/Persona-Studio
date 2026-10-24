import { beforeAll, describe, expect, it } from "vitest";
import { getCitation, citationStatuses } from "@/lib/server/repos/citations";
import { requeueSource } from "@/lib/server/repos/knowledge";
import { ingestSource } from "@/lib/server/ingestion/ingest";
import { removeSource } from "@/lib/server/knowledge-service";
import { seedCitedConversation, seedUser } from "./helpers";

/** T062: citation snapshots survive source replacement and removal (FR-013, FR-014). */
describe("citation snapshots", () => {
  let ctx: Awaited<ReturnType<typeof seedCitedConversation>>;
  beforeAll(async () => {
    ctx = await seedCitedConversation();
  });

  it("starts current, with the captured passage and a live chunk", async () => {
    expect(ctx.citation).toBeDefined();
    const dto = await getCitation(ctx.db, ctx.ownerId, ctx.citation.id);
    expect(dto).toMatchObject({
      status: "current",
      sourceVersion: 1,
      conversationId: ctx.conversationId,
      liveChunkAvailable: true,
    });
    expect(dto!.passage).toContain("1923");
  });

  it("reports `changed` after the source is replaced, keeping the captured passage", async () => {
    const path = `knowledge/${ctx.ownerId}/${ctx.personaId}/replaced.txt`;
    await ctx.blob.put(
      path,
      "The keeper's log was rewritten. Nothing about lamps here.",
      "text/plain",
    );
    const row = await requeueSource(ctx.db, ctx.ownerId, ctx.sourceId, {
      blobPath: path,
    });
    expect(row?.version).toBe(2);
    await ingestSource(ctx.db, {
      v: 1,
      ownerId: ctx.ownerId,
      personaId: ctx.personaId,
      sourceId: ctx.sourceId,
      sourceVersion: 2,
      reason: "replace",
    });

    const dto = await getCitation(ctx.db, ctx.ownerId, ctx.citation.id);
    expect(dto).toMatchObject({ status: "changed", sourceVersion: 1 });
    expect(dto!.passage).toBe(ctx.citation.passage);
    const statuses = await citationStatuses(ctx.db, ctx.ownerId, [
      ctx.citation.messageId,
    ]);
    expect(statuses.get(ctx.citation.id)).toBe("changed");
  });

  it("reports `removed` after the source is deleted, keeping the captured passage", async () => {
    const result = await removeSource(ctx.db, ctx.ownerId, ctx.sourceId);
    expect(result.ok).toBe(true);

    const dto = await getCitation(ctx.db, ctx.ownerId, ctx.citation.id);
    expect(dto).toMatchObject({
      status: "removed",
      liveChunkAvailable: false,
      sourceTitle: "Lighthouse log",
    });
    expect(dto!.passage).toBe(ctx.citation.passage);
  });

  it("never returns a citation to another owner", async () => {
    const stranger = await seedUser("Stranger");
    expect(await getCitation(ctx.db, stranger, ctx.citation.id)).toBeNull();
    const statuses = await citationStatuses(ctx.db, stranger, [
      ctx.citation.messageId,
    ]);
    expect(statuses.size).toBe(0);
  });
});

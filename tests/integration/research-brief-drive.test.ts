import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import { listToolsForSource } from "@/lib/server/repos/tools";
import {
  createResearchRun,
  saveResearchBrief,
} from "@/lib/server/repos/research";
import {
  confirmDriveDocument,
  prepareDriveDocument,
} from "@/lib/server/drive/documents";
import { connectFakeDrive, DRIVE_READ_TOOLS } from "./drive-helpers";
import { seedUser } from "./helpers";

/**
 * 007 T074 (roadmap 1.24.0): save a research brief to Google Drive through 006's Save to
 * Drive. Prepare builds the document on the server (the question, the brief and its
 * numbered sources) and creates nothing; one confirm creates one file with exactly that
 * content (006 FR-020).
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("saving a research brief to Drive", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  let searchToolId: string;

  const run = async (
    personaId: string,
    brief?: { grounded: boolean; text: string },
  ) => {
    const { runId } = await createResearchRun(ctx.db, ctx.ownerId, {
      personaId,
      question: "When was the lamp at Cape Wren relit?",
      searchToolId,
      searchGrant: "auto",
    });
    if (brief)
      await saveResearchBrief(ctx.db, ctx.ownerId, {
        runId,
        text: brief.text,
        grounded: brief.grounded,
        incomplete: false,
        invalidMarkers: [],
        model: "mock",
        citations: brief.grounded
          ? [
              {
                n: "1",
                sourceTitle: "Cape Wren lamp history",
                url: "https://example.org/lamp-history",
                location: "",
                passage: "relit on 3 March 1898",
              },
              {
                n: "2",
                sourceTitle: "Keeper's log",
                url: "https://example.org/keeper-log",
                location: "",
                passage: "3 March",
              },
            ]
          : [],
      });
    return runId;
  };
  const prepare = (personaId: string, runId: string) =>
    prepareDriveDocument(ctx.db, ctx.ownerId, {
      personaId,
      toolSourceId: ctx.toolSourceId,
      origin: "brief",
      runId,
    });

  beforeAll(async () => {
    ctx = await connectFakeDrive({
      tools: [...DRIVE_READ_TOOLS, "create_file"],
    });
    searchToolId = (
      await listToolsForSource(ctx.db, ctx.ownerId, ctx.toolSourceId)
    )[0].id;
  });
  afterAll(async () => {
    setBlobStoreForTests(undefined);
    await ctx.fake.close();
  });

  it("prepares the question, the brief and its sources, and creates nothing", async () => {
    const runId = await run(ctx.personaId, {
      grounded: true,
      text: "The lamp was relit on 3 March 1898 [1], as the keeper logged [2].",
    });
    const before = ctx.fake.drive!.created.length;
    const r = await prepare(ctx.personaId, runId);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data).toMatchObject({
      origin: "brief",
      title: "When was the lamp at Cape Wren relit?",
      sourceCount: 2,
    });
    expect(r.data.content).toMatch(
      /^# When was the lamp at Cape Wren relit\?\n\nThe lamp was relit on 3 March 1898 \[1\], as the keeper logged \[2\]\./,
    );
    expect(r.data.content).toContain("https://example.org/lamp-history");
    expect(r.data.content).toContain("https://example.org/keeper-log");
    expect(ctx.fake.drive!.created.length).toBe(before);

    // One confirm creates one file with that exact content.
    const c = await confirmDriveDocument(ctx.db, ctx.ownerId, {
      creationId: r.data.creationId,
      title: r.data.title,
    });
    expect(c.ok && c.data.status).toBe("created");
    expect(ctx.fake.drive!.created.length).toBe(before + 1);
    expect(ctx.fake.drive!.created.at(-1)!.text).toBe(r.data.content);
  });

  it("refuses a run with no brief yet, and a brief that found nothing", async () => {
    const none = await run(ctx.personaId);
    expect(await prepare(ctx.personaId, none)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    const empty = await run(ctx.personaId, {
      grounded: false,
      text: "I couldn't find an answer.",
    });
    expect(await prepare(ctx.personaId, empty)).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });

  it("refuses another persona's run and another owner's run", async () => {
    const otherPersona = (
      await createPersona(ctx.db, ctx.ownerId, { name: "Other" })
    ).id;
    const runId = await run(otherPersona, { grounded: true, text: "Yes [1]." });
    expect(await prepare(ctx.personaId, runId)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    const stranger = await seedUser("Stranger");
    expect(
      await prepareDriveDocument(ctx.db, stranger, {
        personaId: ctx.personaId,
        toolSourceId: ctx.toolSourceId,
        origin: "brief",
        runId,
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});

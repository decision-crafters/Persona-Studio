import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import {
  artifactVersions,
  artifacts,
  pendingFileDeletions,
  researchBriefs,
  runs,
} from "@/lib/server/db/schema";
import {
  getBlobStore,
  memoryBlobStore,
  setBlobStoreForTests,
  type BlobStore,
} from "@/lib/server/blob";
import {
  createOwnerMarkdown,
  deleteArtifact,
} from "@/lib/server/artifacts/service";
import { insertArtifact } from "@/lib/server/repos/artifacts";
import {
  deletePersona,
  drainPendingFileDeletions,
} from "@/lib/server/persona-delete";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/** 011 T035: real deletion and the persona cascade (AR7). */
describe("artifact deletion", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  const blob = memoryBlobStore();

  beforeAll(async () => {
    setBlobStoreForTests(blob);
    db = await getDb();
    ownerId = await seedUser();
  });

  it("does nothing until confirm is true", async () => {
    const personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
    const created = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Keep me",
      content: "still here",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const refused = await deleteArtifact(db, ownerId, {
      artifactId: created.data.artifactId,
      confirm: false,
    });
    expect(refused.ok).toBe(false);
    const [row] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, created.data.artifactId));
    expect(row?.title).toBe("Keep me");
  });

  it("removes version files and retries when storage fails", async () => {
    const personaId = (await createPersona(db, ownerId, { name: "Bea" })).id;
    const created = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Gone",
      content: "delete me",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const [version] = await db
      .select()
      .from(artifactVersions)
      .where(eq(artifactVersions.artifactId, created.data.artifactId));
    expect(blob.files.has(version!.blobPath)).toBe(true);
    const failing: BlobStore = {
      ...getBlobStore(),
      del: async () => {
        throw new Error("storage unavailable");
      },
    };
    setBlobStoreForTests(failing);
    const removed = await deleteArtifact(db, ownerId, {
      artifactId: created.data.artifactId,
      confirm: true,
    });
    expect(removed.ok).toBe(true);
    expect(
      await db
        .select()
        .from(artifacts)
        .where(eq(artifacts.id, created.data.artifactId)),
    ).toHaveLength(0);
    const pending = await db
      .select()
      .from(pendingFileDeletions)
      .where(eq(pendingFileDeletions.path, version!.blobPath));
    expect(pending).toHaveLength(1);
    expect(blob.files.has(version!.blobPath)).toBe(true);

    setBlobStoreForTests(blob);
    await drainPendingFileDeletions(db, ownerId);
    expect(blob.files.has(version!.blobPath)).toBe(false);
    expect(
      await db
        .select()
        .from(pendingFileDeletions)
        .where(eq(pendingFileDeletions.ownerId, ownerId)),
    ).toHaveLength(0);
  });

  it("deletes a persona's artifact files with the persona", async () => {
    const personaId = (await createPersona(db, ownerId, { name: "Cy" })).id;
    const created = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "With the persona",
      content: "cascade",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const [version] = await db
      .select()
      .from(artifactVersions)
      .where(eq(artifactVersions.artifactId, created.data.artifactId));
    expect(await deletePersona(db, ownerId, personaId)).toBe(true);
    expect(blob.files.has(version!.blobPath)).toBe(false);
    expect(
      await db
        .select()
        .from(artifacts)
        .where(eq(artifacts.personaId, personaId)),
    ).toHaveLength(0);
  });

  it("leaves a linked research run and brief in place", async () => {
    const personaId = (await createPersona(db, ownerId, { name: "Dee" })).id;
    const runId = randomUUID();
    await db.insert(runs).values({
      id: runId,
      ownerId,
      personaId,
      kind: "research",
      status: "complete",
    });
    await db.insert(researchBriefs).values({
      runId,
      ownerId,
      text: "A synthetic brief.",
    });
    const artifactId = randomUUID();
    const blobPath = `artifacts/${ownerId}/${artifactId}/v1-brief.md`;
    await getBlobStore().put(blobPath, "brief", "text/markdown");
    await insertArtifact(db, ownerId, {
      id: artifactId,
      personaId,
      type: "research_brief",
      origin: "research_run",
      title: "Brief",
      runId,
      version: {
        origin: "research_brief",
        filename: "brief.md",
        mimeType: "text/markdown",
        blobPath,
        byteSize: 5,
        sha256: "ab".repeat(32),
      },
    });
    const removed = await deleteArtifact(db, ownerId, {
      artifactId,
      confirm: true,
    });
    expect(removed.ok).toBe(true);
    expect(await db.select().from(runs).where(eq(runs.id, runId))).toHaveLength(
      1,
    );
    expect(
      await db
        .select()
        .from(researchBriefs)
        .where(eq(researchBriefs.runId, runId)),
    ).toHaveLength(1);
  });
});

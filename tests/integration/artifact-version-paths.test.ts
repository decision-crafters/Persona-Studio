import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb, type Db } from "@/lib/server/db/client";
import { artifactVersions } from "@/lib/server/db/schema";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import {
  createArtifactTextVersion,
  createOwnerMarkdown,
  restoreArtifactVersion,
} from "@/lib/server/artifacts/service";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/**
 * Saves of one artifact made at once each keep their own file: every version row points
 * at a path no other row uses, and that file holds the bytes the row's hash describes.
 */
const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

describe("versions saved at once", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  const blob = memoryBlobStore();

  beforeAll(async () => {
    setBlobStoreForTests(blob);
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Keeper" })).id;
  });

  async function note() {
    const made = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Note",
      content: "A synthetic note.",
    });
    if (!made.ok) throw new Error("setup");
    return made.data.artifactId;
  }

  async function expectOwnFiles(artifactId: string, versions: number) {
    const rows = await db
      .select()
      .from(artifactVersions)
      .where(eq(artifactVersions.artifactId, artifactId));
    expect(rows).toHaveLength(versions);
    expect(new Set(rows.map((r) => r.blobPath)).size).toBe(versions);
    for (const row of rows) {
      const file = blob.files.get(row.blobPath);
      expect(file && sha256(file.bytes)).toBe(row.sha256);
    }
  }

  it("keeps each edit's own file", async () => {
    const artifactId = await note();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        createArtifactTextVersion(db, ownerId, {
          artifactId,
          content: `Synthetic version ${i}.`,
        }),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    await expectOwnFiles(artifactId, 7);
  });

  it("keeps each restore's own file", async () => {
    const artifactId = await note();
    const edited = await createArtifactTextVersion(db, ownerId, {
      artifactId,
      content: "A second synthetic version.",
    });
    expect(edited.ok).toBe(true);
    const results = await Promise.all([
      restoreArtifactVersion(db, ownerId, { artifactId, version: 1 }),
      createArtifactTextVersion(db, ownerId, {
        artifactId,
        content: "A third synthetic version.",
      }),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    await expectOwnFiles(artifactId, 4);
  });
});

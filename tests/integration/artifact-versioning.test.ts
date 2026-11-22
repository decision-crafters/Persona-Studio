import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import {
  compareArtifactVersions,
  createArtifactTextVersion,
  createOwnerMarkdown,
  getArtifactDetail,
  restoreArtifactVersion,
} from "@/lib/server/artifacts/service";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/** 011 T022: compare, restore, and owner text edits. */
describe("artifact versioning", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
  });

  it("compares lines and restores an older version as vN+1", async () => {
    const created = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Draft",
      content: "alpha\nomega",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const edited = await createArtifactTextVersion(db, ownerId, {
      artifactId: created.data.artifactId,
      content: "alpha\nbeta\nomega",
      summary: "Added a line",
    });
    expect(edited.ok && edited.data.version).toBe(2);
    const detail = await getArtifactDetail(db, ownerId, {
      artifactId: created.data.artifactId,
      version: 2,
    });
    expect(detail.ok && detail.data.version.origin).toBe("owner_edit");
    const diff = await compareArtifactVersions(db, ownerId, {
      artifactId: created.data.artifactId,
      leftVersion: 1,
      rightVersion: 2,
    });
    expect(diff.ok && diff.data.mode).toBe("text");
    if (diff.ok && diff.data.mode === "text") {
      expect(
        diff.data.lines?.some(
          (line) => line.kind === "add" && line.text === "beta",
        ),
      ).toBe(true);
    }
    const restored = await restoreArtifactVersion(db, ownerId, {
      artifactId: created.data.artifactId,
      version: 1,
    });
    expect(restored.ok && restored.data.version).toBe(3);
    const v1 = await getArtifactDetail(db, ownerId, {
      artifactId: created.data.artifactId,
      version: 1,
    });
    const v3 = await getArtifactDetail(db, ownerId, {
      artifactId: created.data.artifactId,
      version: 3,
    });
    expect(v3.ok && v3.data.version.origin).toBe("restore");
    expect(v3.ok && v3.data.textContent).toBe(v1.ok ? v1.data.textContent : "");
    expect(v1.ok && v1.data.textContent).toContain("alpha");
  });

  it("rejects a title over 200 characters and a note over 200 KB", async () => {
    const created = await createOwnerMarkdown(db, ownerId, {
      personaId,
      title: "Bounds",
      content: "short",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const longTitle = await createArtifactTextVersion(db, ownerId, {
      artifactId: created.data.artifactId,
      content: "still short",
      title: "x".repeat(201),
    });
    expect(longTitle.ok).toBe(false);
    const huge = await createArtifactTextVersion(db, ownerId, {
      artifactId: created.data.artifactId,
      content: "x".repeat(200 * 1024 + 1),
    });
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error.code).toBe("invalid_input");
  });
});

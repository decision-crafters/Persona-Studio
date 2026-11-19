import { afterEach, describe, expect, it } from "vitest";
import {
  deleteResearchSnapshots,
  getResearchSnapshot,
  memoryBlobStore,
  putResearchSnapshot,
  researchSnapshotPath,
  setBlobStoreForTests,
} from "@/lib/server/blob";

/** 007 T015: private research snapshots, within the 001 file limit, deleted per run. */
describe("research snapshots", () => {
  afterEach(() => {
    setBlobStoreForTests(undefined);
    delete process.env.KNOWLEDGE_MAX_FILE_MB;
  });

  it("puts, gets and deletes a run's snapshots under research/", async () => {
    const store = memoryBlobStore();
    setBlobStoreForTests(store);
    const p = researchSnapshotPath("o1", "p1", "r1", "pg1");
    expect(p).toBe("research/o1/p1/r1/pg1.txt");
    expect(await putResearchSnapshot(p, "The lamp was relit.")).toEqual({
      bytes: 19,
    });
    expect(await getResearchSnapshot(p)).toBe("The lamp was relit.");
    await store.put("knowledge/o1/p1/keep.txt", "keep", "text/plain");
    await deleteResearchSnapshots([p, "knowledge/o1/p1/keep.txt"]);
    expect(await getResearchSnapshot(p)).toBeNull();
    // Only research paths are deleted.
    expect(store.files.has("knowledge/o1/p1/keep.txt")).toBe(true);
  });

  it("refuses a snapshot over the 001 file limit", async () => {
    setBlobStoreForTests(memoryBlobStore());
    process.env.KNOWLEDGE_MAX_FILE_MB = "0.000001";
    await expect(
      putResearchSnapshot("research/o/p/r/x.txt", "too long for the limit"),
    ).rejects.toThrow();
  });
});

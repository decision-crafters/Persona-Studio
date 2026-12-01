import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scanLog, viewsOf } from "../workflow/scan-log";

/**
 * The credential scan of the workflow event log (003 RN6, schedules). The engine writes
 * and renames files while it runs, so the scan must neither crash on one nor miss one.
 */
describe("scanLog", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "scan-log-"));
    mkdirSync(join(root, "a"));
    mkdirSync(join(root, "b"));
    writeFileSync(join(root, "a", "1.json"), "one");
    writeFileSync(join(root, "b", "2.json.tmp"), "two SECRET");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  /** Scans for SECRET, running `during` once when the first file is read. */
  const scan = async (during: () => void = () => {}, opts = {}) => {
    let done = false;
    return scanLog(root, {
      wait: 1,
      ...opts,
      read: (p) => {
        const raw = readFileSync(p);
        if (!done) {
          done = true;
          during();
        }
        return raw;
      },
    });
  };
  const found = (files: { path: string; views: string[] }[]) =>
    files
      .filter((f) => f.views.some((v) => v.includes("SECRET")))
      .map((f) => f.path.slice(root.length + 1));

  it("reads every file once when nothing changes", async () => {
    const files = await scan();
    expect(files.map((f) => f.path.slice(root.length + 1)).sort()).toEqual([
      join("a", "1.json"),
      join("b", "2.json.tmp"),
    ]);
    expect(found(files)).toEqual([join("b", "2.json.tmp")]);
  });
  it("a file renamed before it is read is read under its new name", async () => {
    const files = await scan(() =>
      renameSync(join(root, "b", "2.json.tmp"), join(root, "b", "2.json")),
    );
    expect(found(files)).toEqual([join("b", "2.json")]);
  });
  it("a file moved into a folder already listed isn't missed", async () => {
    const files = await scan(() =>
      renameSync(join(root, "b", "2.json.tmp"), join(root, "a", "0.json")),
    );
    expect(found(files)).toEqual([join("a", "0.json")]);
  });
  it("a file written into a folder already listed isn't missed", async () => {
    const files = await scan(() =>
      writeFileSync(join(root, "a", "late.json"), "SECRET late"),
    );
    expect(found(files)).toContain(join("a", "late.json"));
  });
  it("a file rewritten after it was read is read again", async () => {
    const files = await scan(() =>
      writeFileSync(join(root, "a", "1.json"), "now with SECRET"),
    );
    expect(found(files)).toContain(join("a", "1.json"));
  });
  it("a file that is gone for good doesn't fail the scan", async () => {
    const files = await scan(() => rmSync(join(root, "b", "2.json.tmp")));
    expect(files).toHaveLength(1);
  });
  it("what was read is kept even if the file is gone by the end", async () => {
    writeFileSync(join(root, "a", "1.json"), "SECRET, briefly");
    const files = await scan(() => rmSync(join(root, "a", "1.json")));
    expect(found(files)).toContain(join("a", "1.json"));
  });
  it("what a file said before it was rewritten is kept too", async () => {
    writeFileSync(join(root, "a", "1.json"), "SECRET, briefly");
    const files = await scan(() =>
      writeFileSync(join(root, "a", "1.json"), "nothing here now"),
    );
    expect(found(files)).toContain(join("a", "1.json"));
  });
  it("a folder that is gone for good doesn't either", async () => {
    const files = await scan(() =>
      rmSync(join(root, "b"), { recursive: true }),
    );
    expect(files).toHaveLength(1);
  });
  describe("changes while listing", () => {
    const at = (path: string, nth: number, then: () => void) => {
      let n = 0;
      return (p: string) => {
        if (p === join(root, path) && ++n === nth) then();
      };
    };
    it("a file that goes before it is looked at (the CI crash)", async () => {
      const files = await scanLog(root, {
        wait: 1,
        look: at("b/2.json.tmp", 1, () =>
          renameSync(join(root, "b", "2.json.tmp"), join(root, "b", "3.json")),
        ),
      });
      expect(found(files)).toEqual([join("b", "3.json")]);
    });
    it("a folder that goes before it is opened", async () => {
      // Looked at twice a listing: before its stat, and before it is opened.
      const files = await scanLog(root, {
        wait: 1,
        look: at("b", 2, () => rmSync(join(root, "b"), { recursive: true })),
      });
      expect(files).toHaveLength(1);
    });
    it("a file moved into a folder already listed, during a listing", async () => {
      // Missed by that listing under both names, with nothing left unread.
      const files = await scanLog(root, {
        wait: 1,
        look: at("b", 1, () =>
          renameSync(join(root, "b", "2.json.tmp"), join(root, "a", "0.json")),
        ),
        read: readFileSync,
      });
      expect(found(files)).toEqual([join("a", "0.json")]);
    });
    it("the same, in the first listing of an otherwise empty log", async () => {
      rmSync(join(root, "a", "1.json"));
      const files = await scanLog(root, {
        wait: 1,
        look: at("b", 1, () =>
          renameSync(join(root, "b", "2.json.tmp"), join(root, "a", "0.json")),
        ),
      });
      expect(found(files)).toEqual([join("a", "0.json")]);
    });
  });
  it("a file that couldn't be read at first is read before the scan ends", async () => {
    let failed = false;
    const files = await scanLog(root, {
      wait: 1,
      read: (p) => {
        if (p.endsWith(".tmp") && !failed) {
          failed = true;
          throw Object.assign(new Error("gone"), { code: "ENOENT" });
        }
        return readFileSync(p);
      },
    });
    expect(found(files)).toEqual([join("b", "2.json.tmp")]);
  });
  it("fails, rather than passing half a scan, when the log never settles", async () => {
    let n = 0;
    await expect(
      scanLog(root, {
        wait: 1,
        tries: 5,
        read: (p) => {
          writeFileSync(join(root, "a", `more-${n++}.json`), "x");
          return readFileSync(p);
        },
      }),
    ).rejects.toThrow(/didn't settle/);
  });
  it("any other error fails the scan", async () => {
    await expect(
      scanLog(root, {
        read: () => {
          throw Object.assign(new Error("no"), { code: "EACCES" });
        },
      }),
    ).rejects.toThrow("no");
    await expect(
      scanLog(join(root, "missing"), { wait: 1, tries: 3 }),
    ).rejects.toThrow();
  });
  it("sees inside base64 and gzipped base64", () => {
    const b64 = Buffer.from(
      "a SECRET that is long enough to be encoded",
    ).toString("base64");
    const gz = gzipSync(
      "a SECRET that is long enough to be encoded, twice over",
    ).toString("base64");
    for (const t of [b64, gz])
      expect(
        viewsOf(Buffer.from(`{"v":"${t}"}`)).some((v) => v.includes("SECRET")),
      ).toBe(true);
  });
});

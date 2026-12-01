import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

/**
 * Reads every file of the workflow event log, for the tests that check no credential is in
 * it. The engine writes and renames files meanwhile, so a single walk can crash on a file
 * that just went, or miss one that moved into a folder already listed. It is done only
 * when two listings in a row are the same and everything in them has been read. What was
 * read stays in the result even if the file is gone by then.
 */
export type ScannedFile = { path: string; views: string[] };

/** The file as text, and what its base64 runs decode to (plain or gzipped). */
export function viewsOf(raw: Buffer): string[] {
  const views = [raw.toString("utf8")];
  for (const m of views[0].match(/[A-Za-z0-9+/=]{40,}/g) ?? []) {
    const b = Buffer.from(m, "base64");
    views.push(b.toString("utf8"));
    try {
      views.push(gunzipSync(b).toString("utf8"));
    } catch {}
  }
  return views;
}

const gone = (e: unknown) =>
  ["ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException).code ?? "");

/** Each file now, with what changes when it is rewritten. */
function list(
  root: string,
  look: (path: string) => void = () => {},
): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    look(d);
    for (const name of readdirSync(d)) {
      const path = join(d, name);
      try {
        look(path);
        const s = statSync(path);
        if (s.isDirectory()) walk(path);
        else out.set(path, `${s.ino}:${s.size}:${s.mtimeMs}`);
      } catch (e) {
        // A file or folder gone, or renamed: the next listing has its new name. Only a
        // missing log itself fails the scan.
        if (!gone(e)) throw e;
      }
    }
  };
  walk(root);
  return out;
}

const same = (a: Map<string, string>, b: Map<string, string>) =>
  a.size === b.size && [...a].every(([p, sig]) => b.get(p) === sig);

export async function scanLog(
  root: string,
  opts: {
    tries?: number;
    wait?: number;
    read?: (path: string) => Buffer;
    /** Called before each file or folder is looked at (for this scan's own tests). */
    look?: (path: string) => void;
  } = {},
): Promise<ScannedFile[]> {
  // About half a minute: other workflow tests may be writing to the same log.
  const { tries = 1500, wait = 20, read = readFileSync } = opts;
  const scanned = new Map<string, ScannedFile>();
  const done = new Map<string, string>();
  let before: Map<string, string> | null = null;
  for (let i = 0; i < tries; i++) {
    const now = list(root, opts.look);
    const unread = [...now].filter(([path, sig]) => done.get(path) !== sig);
    if (before && !unread.length && same(before, now))
      return [...scanned.values()];
    for (const [path, sig] of unread) {
      try {
        const views = viewsOf(read(path));
        const had = scanned.get(path)?.views ?? [];
        scanned.set(path, { path, views: [...had, ...views] });
        done.set(path, sig);
      } catch (e) {
        if (!gone(e)) throw e;
      }
    }
    before = now;
    await new Promise((r) => setTimeout(r, wait));
  }
  throw new Error("the workflow log didn't settle, so it wasn't fully scanned");
}

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 019 T018 (FR-012, AC7): email can't be reached from model output, tools, rooms, runs,
 * schedules or imports. Only the account folder, its two routes and its actions import the
 * senders, and none of them passes a sender on.
 */
const ROOT = process.cwd();
const PRIVATE = ["lib/server/account/email", "lib/server/account/reset"];
const ALLOWED: Record<string, string[]> = {
  "lib/server/account/email": [
    "lib/server/account/reset.ts",
    "lib/server/actions/account.ts",
    "app/api/account/reset-request/route.ts",
    "app/api/account/reset/route.ts",
  ],
  "lib/server/account/reset": [
    "app/api/account/reset-request/route.ts",
    "app/api/account/reset/route.ts",
  ],
};
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`]([^"'`]+)["'`]/g;

function files(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (e) => {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) return files(p);
      return /\.(?:ts|tsx|mts|mjs|js)$/.test(e.name) ? [p] : [];
    },
  );
}

function target(from: string, specifier: string): string | null {
  const p = specifier.startsWith("@/")
    ? specifier.slice(2)
    : specifier.startsWith(".")
      ? path.posix.join(path.posix.dirname(from), specifier)
      : null;
  return p && p.replace(/\.(?:ts|js|mjs)$/, "");
}

function violations(file: string, source: string): string[] {
  const out: string[] = [];
  for (const [, specifier] of source.matchAll(SPECIFIER)) {
    const t = target(file, specifier);
    if (t && PRIVATE.includes(t) && !ALLOWED[t].includes(file))
      out.push(`${file} imports ${t}`);
  }
  const reExport =
    /\bexport\s+(?:\*|\{[^}]*\})[^;]*?from\s*["'`]([^"'`]+)["'`]/g;
  for (const [, specifier] of source.matchAll(reExport)) {
    const t = target(file, specifier);
    if (t && PRIVATE.includes(t)) out.push(`${file} re-exports ${t}`);
  }
  return out;
}

describe("account email boundary", () => {
  it("is respected everywhere", () => {
    const all = [
      ...["lib", "app", "components", "scripts"].flatMap(files),
      "proxy.ts",
      "instrumentation.ts",
    ];
    expect(all).toContain("lib/server/account/email.ts");
    expect(
      all.flatMap((f) =>
        violations(f, readFileSync(path.join(ROOT, f), "utf8")),
      ),
    ).toEqual([]);
  });

  it.each([
    ['import { sendTest } from "@/lib/server/account/email";'],
    ['import * as e from "../account/email";'],
    ['import "../account/email.ts";'],
    ['const e = await import("../account/email");'],
    ['const e = require("../account/email");'],
    ['export * from "../account/email";'],
  ])("catches %s", (source) => {
    expect(violations("lib/server/rooms/x.ts", source)).not.toEqual([]);
  });

  it("catches a re-export from inside an allowed file", () => {
    expect(
      violations(
        "lib/server/actions/account.ts",
        'export { sendTest } from "../account/email";',
      ),
    ).not.toEqual([]);
  });
});

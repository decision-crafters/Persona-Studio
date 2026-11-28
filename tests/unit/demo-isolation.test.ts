import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 016 T015 (research R11, threat rows DM3, DM7): the sandbox's code imports nothing
 * owner-scoped and nothing test-only. ESLint enforces the same rule; this checks the files
 * as they are, including any the lint config might miss.
 */
const ROOTS = ["lib/server/demo", "app/api/demo", "app/try", "components/demo"];
const BLOCKED = [
  // Server modules only: lib/chat/types (shared message types) is fine.
  /(server\/|^\.\.\/)repos(\/|$)/,
  /(server\/|^\.\.\/)chat\//,
  /(server\/|^\.\.\/)rooms\//,
  /(server\/|^\.\.\/)runs\//,
  /(server\/|^\.\.\/)schedules\//,
  /knowledge-service/,
  /memory-service/,
  /tool-service/,
  /persona-service/,
  /settings-service/,
  /studio-data/,
  /mcp\/policy/,
  /mock-model/,
  /^ai\/test$/,
  /(^|\/)require-owner$/,
  /(^|\/)lib\/server\/auth$|^\.\.\/auth$/,
];

function files(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory()
      ? files(p)
      : /\.(ts|tsx)$/.test(p)
        ? [p]
        : [];
  });
}

const imports = (src: string) =>
  [...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map(
    (m) => m[1],
  );

describe("demo sandbox isolation", () => {
  const all = ROOTS.flatMap(files);

  it("finds the sandbox's files", () => {
    expect(all.some((f) => f.endsWith("lib/server/demo/limits.ts"))).toBe(true);
  });

  it("imports nothing owner-scoped or test-only (switch.ts reads only the demo setting)", () => {
    const bad = all
      .filter((f) => !f.endsWith("lib/server/demo/switch.ts"))
      .flatMap((f) =>
        imports(readFileSync(f, "utf8"))
          .filter((i) => BLOCKED.some((b) => b.test(i)))
          .map((i) => `${f}: ${i}`),
      );
    expect(bad).toEqual([]);
  });

  it("switch.ts reads only the deployment and workspace settings tables", () => {
    const src = readFileSync("lib/server/demo/switch.ts", "utf8");
    expect(imports(src).sort()).toEqual([
      "../db/client",
      "../db/schema",
      "drizzle-orm",
    ]);
    expect(src).toMatch(
      /import \{ deployment, workspaceSettings \} from "\.\.\/db\/schema"/,
    );
  });
});

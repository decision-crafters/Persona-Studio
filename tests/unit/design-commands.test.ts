import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { main as tokensMain } from "@/scripts/design-tokens";
import { main as checkMain } from "@/scripts/design-check";
import { designMd } from "./fixtures/design-fixture";

/** 015 T013 (contracts/commands.md): design:tokens and design:check. */
function repo(md = designMd()) {
  const root = mkdtempSync(join(tmpdir(), "design-"));
  mkdirSync(join(root, "app"));
  writeFileSync(join(root, "DESIGN.md"), md);
  writeFileSync(
    join(root, "app/globals.css"),
    '@import "tailwindcss";\n@import "./design-tokens.css";\n',
  );
  return root;
}
const quiet = () => {
  const lines: string[] = [];
  return { lines, log: (l: string) => lines.push(l) };
};

describe("design:tokens", () => {
  it("writes app/design-tokens.css and is deterministic", async () => {
    const root = repo();
    expect(await tokensMain([], { root, ...quiet() })).toBe(0);
    const first = readFileSync(join(root, "app/design-tokens.css"), "utf8");
    expect(first).toMatch(/^\/\* GENERATED from DESIGN\.md/);
    expect(await tokensMain([], { root, ...quiet() })).toBe(0);
    expect(readFileSync(join(root, "app/design-tokens.css"), "utf8")).toBe(
      first,
    );
  });

  it("exits 1 on an invalid DESIGN.md, naming the line", async () => {
    const root = repo("---\nversion: alpha\ncolors:\n  - red\n---\n");
    const out = quiet();
    expect(await tokensMain([], { root, ...out })).toBe(1);
    expect(out.lines.join("\n")).toMatch(/DESIGN\.md:4 syntax/);
  });

  it("exits 1 on an unresolved reference", async () => {
    const root = repo(
      designMd({ yaml: 'version: alpha\ncolors:\n  a: "{colors.nope}"' }),
    );
    expect(await tokensMain([], { root, ...quiet() })).toBe(1);
  });
});

describe("design:check", () => {
  it("passes after design:tokens and fails once the generated file is edited", async () => {
    const root = repo();
    await tokensMain([], { root, ...quiet() });
    expect(await checkMain([], { root, ...quiet() })).toBe(0);
    const path = join(root, "app/design-tokens.css");
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace(
        "--primary: #c6db9d",
        "--primary: #ff0000",
      ),
    );
    const out = quiet();
    expect(await checkMain([], { root, ...out })).toBe(1);
    expect(out.lines.join("\n")).toMatch(/app\/design-tokens\.css:1 generated/);
  });

  it("fails when the generated file is missing", async () => {
    const root = repo();
    expect(await checkMain([], { root, ...quiet() })).toBe(1);
  });

  it("passes on this repository", async () => {
    expect(await checkMain([], { root: process.cwd(), ...quiet() })).toBe(0);
  });

  it("fails when a replaced permission word is user-facing", async () => {
    const root = repo();
    await tokensMain([], { root, ...quiet() });
    mkdirSync(join(root, "components"));
    writeFileSync(
      join(root, "components/tools.tsx"),
      'export function Tools() {\n  return <option value="approval">Needs approval</option>;\n}\n',
    );
    const out = quiet();
    expect(await checkMain([], { root, ...out })).toBe(1);
    expect(out.lines.join("\n")).toMatch(/Needs approval/);
  });

  it("allows a stored permission value and a comment", async () => {
    const root = repo();
    await tokensMain([], { root, ...quiet() });
    mkdirSync(join(root, "components"));
    writeFileSync(
      join(root, "components/tools.tsx"),
      '// Needs approval stays in comments\nexport function Tools() {\n  return <option value="approval">Asks first</option>;\n}\n',
    );
    expect(await checkMain([], { root, ...quiet() })).toBe(0);
  });
});

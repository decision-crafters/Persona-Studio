import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** 019 T047 (FR-020): the command needs a terminal, and takes no secret any other way. */
const SECRET = "never-print-this";
const bogus = `postgresql://u:${SECRET}@127.0.0.1:1/db`;

function run(args: string[] = []) {
  return spawnSync(
    path.join("node_modules", ".bin", "tsx"),
    ["--conditions=react-server", "scripts/owner-reset-password.ts", ...args],
    {
      encoding: "utf8",
      input: `${bogus}\nowner@example.test\n`,
      env: { ...process.env, DATABASE_URL: bogus, POSTGRES_URL: bogus },
      timeout: 20_000,
    },
  );
}

describe("owner:reset-password process", () => {
  it.each([[[]], [[bogus]]])(
    "exits 2 without a terminal, before connecting (%#)",
    (args) => {
      const r = run(args);
      expect(r.status).toBe(2);
      expect(r.stderr).toMatch(/terminal/);
      expect(r.stdout + r.stderr).not.toContain(SECRET);
    },
    30_000,
  );

  it("reads no environment variable or argument", () => {
    for (const f of [
      "scripts/owner-reset-password.ts",
      "lib/server/account/reset-command.ts",
    ]) {
      const source = readFileSync(f, "utf8");
      expect(source).not.toMatch(/process\.env|argv|getDb\(/);
    }
  });

  it("is the documented package script", () => {
    const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
    expect(scripts["owner:reset-password"]).toBe(
      "tsx --conditions=react-server scripts/owner-reset-password.ts",
    );
  });
});

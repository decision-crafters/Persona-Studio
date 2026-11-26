import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { checkDesign, FILES } from "../lib/design/rules";

/**
 * pnpm design:check (015 FR-007, FR-008; contracts/commands.md), run in CI. Checks
 * DESIGN.md (sections, syntax, references, contrast), that app/design-tokens.css is
 * up to date, and app/globals.css (no redefined tokens; no hardcoded colours outside
 * DESIGN.md's documented exceptions). Offline. Exit 0 when every rule passes, 1 otherwise.
 */

/** On since 015 PR2 (T027): the stylesheet is on the tokens. */
export const HARDCODED_RULE = true;

export type Deps = { root: string; log: (line: string) => void };

export async function main(
  _argv: string[],
  deps: Partial<Deps> = {},
): Promise<number> {
  const root = deps.root ?? process.cwd();
  const log = deps.log ?? ((l: string) => process.stdout.write(`${l}\n`));
  const read = (file: string) => {
    const path = join(root, file);
    return existsSync(path) ? readFileSync(path, "utf8") : null;
  };
  const designMd = read(FILES.design);
  if (designMd === null) {
    log(`${FILES.design}:1 syntax — DESIGN.md is missing`);
    return 1;
  }
  const tokensCss = read(FILES.tokens);
  if (tokensCss === null) {
    log(`${FILES.tokens}:1 generated — missing; run pnpm design:tokens`);
    return 1;
  }
  const issues = checkDesign({
    designMd,
    tokensCss,
    globalsCss: read(FILES.globals) ?? "",
    hardcoded: HARDCODED_RULE,
    tokensTs: read(FILES.tokenValues) ?? undefined,
  });
  for (const i of issues) log(i.text);
  log(
    issues.length
      ? `design:check — ${issues.length} problem${issues.length === 1 ? "" : "s"}`
      : "design:check — DESIGN.md and the generated styles agree.",
  );
  return issues.length ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (e: unknown) => {
      process.stderr.write(`${String((e as Error)?.message ?? e)}\n`);
      process.exitCode = 1;
    },
  );
}

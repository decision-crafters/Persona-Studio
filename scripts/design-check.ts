import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { findReplacedPermissionWords } from "../lib/design/permission-words";
import { checkDesign, FILES } from "../lib/design/rules";

function walk(dir: string, pred: (name: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path, pred);
    return pred(name) ? [path] : [];
  });
}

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
  const sources = [
    ...walk(join(root, "components"), (n) => n.endsWith(".tsx")),
    ...walk(
      join(root, "app/mockup"),
      (n) => n.endsWith(".tsx") || n.endsWith(".css"),
    ),
  ].map((path) => ({
    file: relative(root, path).replaceAll("\\", "/"),
    text: readFileSync(path, "utf8"),
    kind: path.endsWith(".css") ? ("css" as const) : ("tsx" as const),
  }));
  const permissionFiles = [
    ...walk(join(root, "app"), (n) => n.endsWith(".tsx")),
    ...walk(join(root, "components"), (n) => n.endsWith(".tsx")),
  ];
  const wordHits = permissionFiles.flatMap((path) =>
    findReplacedPermissionWords(
      relative(root, path).replaceAll("\\", "/"),
      readFileSync(path, "utf8"),
    ),
  );
  const issues = checkDesign({
    designMd,
    tokensCss,
    globalsCss: read(FILES.globals) ?? "",
    hardcoded: HARDCODED_RULE,
    tokensTs: read(FILES.tokenValues) ?? undefined,
    sources,
  });
  for (const i of issues) log(i.text);
  for (const hit of wordHits)
    log(
      `${hit.file}:${hit.line} words — replaced permission word "${hit.word}"`,
    );
  const problems = issues.length + wordHits.length;
  log(
    problems
      ? `design:check — ${problems} problem${problems === 1 ? "" : "s"}`
      : "design:check — DESIGN.md and the generated styles agree.",
  );
  return problems ? 1 : 0;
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

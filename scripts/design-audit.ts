import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import {
  auditDesign,
  renderAudit,
  scanCss,
  scanTsx,
} from "../lib/design/audit";
import { findReplacedPermissionWords } from "../lib/design/permission-words";
import { loadDesign } from "../lib/design/tokens";

/**
 * pnpm design:audit [--out specs/015-design-polish/audit.md] (015 US2; contracts/
 * commands.md). Scans app/globals.css and components/ and lib/ .tsx files for hardcoded colours,
 * radii and durations, matches each to the nearest token of the same role, and writes
 * the findings table. Documented exceptions may remain; any other finding fails (exit 1).
 */
export type Deps = { root: string; log: (line: string) => void };

function tsxFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

export async function main(
  argv: string[],
  deps: Partial<Deps> = {},
): Promise<number> {
  const root = deps.root ?? process.cwd();
  const log = deps.log ?? ((l: string) => process.stdout.write(`${l}\n`));
  const i = argv.indexOf("--out");
  const out = join(
    root,
    i >= 0 && argv[i + 1] ? argv[i + 1] : "specs/015-design-polish/audit.md",
  );
  const design = loadDesign(readFileSync(join(root, "DESIGN.md"), "utf8"));
  const occ = [
    ...scanCss(
      readFileSync(join(root, "app/globals.css"), "utf8"),
      "app/globals.css",
    ),
    ...[
      ...tsxFiles(join(root, "components")),
      ...tsxFiles(join(root, "lib")),
    ].flatMap((f) => scanTsx(readFileSync(f, "utf8"), relative(root, f))),
  ];
  const findings = auditDesign(occ, design);
  const previous = existsSync(out) ? readFileSync(out, "utf8") : "";
  writeFileSync(out, renderAudit(findings, previous));
  const count = (c: string) => findings.filter((f) => f.class === c).length;
  log(
    `design:audit — ${findings.length} values: ${count("equal")} equal, ${count("close")} close, ${count("far")} far, ${count("exception")} exceptions. Wrote ${relative(root, out)}.`,
  );
  const drift = findings.filter((f) => f.class !== "exception");
  if (drift.length) {
    log(
      `design:audit — ${drift.length} undocumented value${drift.length === 1 ? "" : "s"}; replace with a token or document an exception.`,
    );
    return 1;
  }
  const wordHits = [
    ...tsxFiles(join(root, "app")),
    ...tsxFiles(join(root, "components")),
  ].flatMap((path) =>
    findReplacedPermissionWords(
      relative(root, path).replaceAll("\\", "/"),
      readFileSync(path, "utf8"),
    ),
  );
  for (const hit of wordHits)
    log(
      `${hit.file}:${hit.line} words — replaced permission word "${hit.word}"`,
    );
  if (wordHits.length) {
    log(
      `design:audit — ${wordHits.length} replaced permission word${wordHits.length === 1 ? "" : "s"}.`,
    );
    return 1;
  }
  return 0;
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

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  DesignError,
  loadDesign,
  renderTokensCss,
  renderTokenValuesTs,
  resolveTokens,
} from "../lib/design/tokens";

/**
 * pnpm design:tokens (015 contracts/commands.md): writes app/design-tokens.css and
 * lib/design/token-values.ts from the tokens in DESIGN.md. Exit 0 when written, 1 when DESIGN.md is invalid.
 */
export type Deps = { root: string; log: (line: string) => void };

export async function main(
  _argv: string[],
  deps: Partial<Deps> = {},
): Promise<number> {
  const root = deps.root ?? process.cwd();
  const log = deps.log ?? ((l: string) => process.stdout.write(`${l}\n`));
  let design;
  try {
    design = loadDesign(readFileSync(join(root, "DESIGN.md"), "utf8"));
  } catch (e) {
    if (e instanceof DesignError) {
      log(`DESIGN.md:${e.line} ${e.rule} — ${e.message}`);
      return 1;
    }
    throw e;
  }
  const { errors } = resolveTokens(design);
  if (errors.length) {
    for (const e of errors)
      log(`DESIGN.md:${e.line} references — ${e.message}`);
    return 1;
  }
  writeFileSync(join(root, "app/design-tokens.css"), renderTokensCss(design));
  mkdirSync(join(root, "lib/design"), { recursive: true });
  writeFileSync(
    join(root, "lib/design/token-values.ts"),
    renderTokenValuesTs(design),
  );
  log(
    "Wrote app/design-tokens.css and lib/design/token-values.ts from DESIGN.md.",
  );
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

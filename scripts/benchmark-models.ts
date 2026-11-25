/**
 * 017 US4 (contracts/command.md): `pnpm benchmark:models <model-id…> [--out file.md]`.
 * Runs the same eight checks as Settings → Models, one model at a time, with the same
 * 15-call cap, and writes a Markdown report. It stores nothing. Started by hand only
 * (FR-013): locally, or by a manually started GitHub Action.
 *
 * Exit codes: 0 every model passed every core check; 1 a core check failed; 2 a named
 * model has no key or provider (nothing was called), a core check errored, or no model
 * was named.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import type { LanguageModel } from "ai";
import { getChatModel } from "@/lib/server/ai/providers";
import { CHECKS, SUITE_VERSION } from "@/lib/server/benchmarks/checks";
import { runSuite, type CheckResult } from "@/lib/server/benchmarks/run-check";
import { redact } from "@/lib/server/log";

type Deps = {
  getModel: (id: string) => Promise<LanguageModel>;
  log: (line: string) => void;
  writeFile: (path: string, text: string) => Promise<void>;
  now: () => Date;
};

const core = new Set(CHECKS.filter((c) => c.core).map((c) => c.id));
const mark = { pass: "pass", fail: "FAIL", error: "error" } as const;
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ");

function report(
  date: Date,
  runs: { modelId: string; results: CheckResult[]; calls: number }[],
): string {
  const lines = [
    "# Model benchmark report",
    "",
    `Date: ${date.toISOString()}`,
    `Suite version: ${SUITE_VERSION}`,
    `Models: ${runs.map((r) => `\`${r.modelId}\``).join(", ")}`,
    "",
  ];
  for (const r of runs) {
    const passed = r.results.filter((x) => x.status === "pass").length;
    const failedCore = r.results.filter(
      (x) => core.has(x.checkId) && x.status !== "pass",
    );
    lines.push(
      `## ${r.modelId}`,
      "",
      `Score: ${passed}/${r.results.length} · ${r.calls} calls`,
      failedCore.length
        ? `Core checks not passed: ${failedCore.map((x) => `${x.checkId} (${x.status})`).join(", ")}`
        : "Core checks: all passed",
      "",
      "| Check | Core | Status | Time | Reason |",
      "| --- | --- | --- | --- | --- |",
      ...r.results.map(
        (x) =>
          `| ${x.checkId} | ${core.has(x.checkId) ? "yes" : "no"} | ${mark[x.status]} | ${x.ms} ms | ${cell(x.reason)} |`,
      ),
      "",
    );
  }
  // Reasons are already redacted per check (run-check, MB3); redact() would also cut
  // the report to a log line's length.
  return lines.join("\n");
}

export async function main(
  argv: string[],
  env: Record<string, string | undefined> = process.env,
  deps?: Partial<Deps>,
): Promise<number> {
  const d: Deps = {
    getModel: (id) => getChatModel(id, env),
    log: (line) => process.stdout.write(`${redact(line)}\n`),
    writeFile: async (path, text) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, "utf8");
    },
    now: () => new Date(),
    ...deps,
  };
  const outIndex = argv.indexOf("--out");
  const out = outIndex >= 0 ? argv[outIndex + 1] : undefined;
  const ids = argv.filter(
    (a, i) => !a.startsWith("--") && !(outIndex >= 0 && i === outIndex + 1),
  );
  if (!ids.length) {
    d.log(
      "Usage: pnpm benchmark:models <model-id> [<model-id> ...] [--out report.md]",
    );
    return 2;
  }
  // Resolve every model first: a missing key stops the run before any model is called.
  const models: { modelId: string; model: LanguageModel }[] = [];
  for (const modelId of ids) {
    try {
      models.push({ modelId, model: await d.getModel(modelId) });
    } catch (e) {
      d.log(`Can't benchmark ${modelId}: ${(e as Error).message}`);
      return 2;
    }
  }
  const date = d.now();
  const runs: { modelId: string; results: CheckResult[]; calls: number }[] = [];
  for (const { modelId, model } of models) {
    d.log(`Benchmarking ${modelId} …`);
    const { results, calls } = await runSuite(model);
    runs.push({ modelId, results, calls });
    const passed = results.filter((r) => r.status === "pass").length;
    d.log(`${modelId}: ${passed}/${results.length} passed in ${calls} calls`);
    for (const r of results)
      if (r.status !== "pass")
        d.log(
          `  ${modelId} ${r.checkId}: ${r.status}${r.reason ? ` (${r.reason})` : ""}`,
        );
  }
  const text = report(date, runs);
  const path =
    out ??
    `.benchmarks/${date.toISOString().slice(0, 19).replace(/:/g, "-")}.md`;
  await d.writeFile(path, text);
  d.log(`Report: ${path}`);
  const coreResults = runs.flatMap((r) =>
    r.results.filter((x) => core.has(x.checkId)),
  );
  if (coreResults.some((x) => x.status === "fail")) return 1;
  if (coreResults.some((x) => x.status === "error")) return 2;
  return 0;
}

// Run directly (pnpm benchmark:models), not when imported by tests.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (e: unknown) => {
      process.stderr.write(`${redact(String((e as Error)?.message ?? e))}\n`);
      process.exitCode = 2;
    },
  );
}

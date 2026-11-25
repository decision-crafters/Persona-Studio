import { describe, expect, it } from "vitest";
import type { LanguageModel } from "ai";
import { main } from "@/scripts/benchmark-models";
import { createBenchMockModel } from "@/lib/server/ai/mock-bench-models";
import { ProviderNotConfiguredError } from "@/lib/server/ai/providers";
import { SUITE_VERSION } from "@/lib/server/benchmarks/checks";

/** 017 T029 (US4, FR-011, FR-012): the command's report and exit codes. */
const SECRET = "sk-command-test-secret-9876";

function harness(models: Record<string, LanguageModel | "missing">) {
  const out: string[] = [];
  const files: Record<string, string> = {};
  const resolved: string[] = [];
  const deps = {
    getModel: async (id: string) => {
      const m = models[id];
      if (!m || m === "missing")
        throw new ProviderNotConfiguredError(`No key for ${id}`);
      resolved.push(id);
      return m;
    },
    log: (line: string) => out.push(line),
    writeFile: async (path: string, text: string) => {
      files[path] = text;
    },
    now: () => new Date("2026-11-25T12:00:00Z"),
  };
  return { deps, out, files, resolved };
}

describe("pnpm benchmark:models", () => {
  it("writes a report with every check and exits 0 when the core checks pass", async () => {
    const h = harness({
      "mock:bench-pass": createBenchMockModel("bench-pass"),
    });
    const code = await main(
      ["mock:bench-pass", "--out", "r.md"],
      { OLLAMA_API_KEY: SECRET },
      h.deps,
    );
    expect(code).toBe(0);
    const report = h.files["r.md"]!;
    expect(report).toContain("2026-11-25");
    expect(report).toContain(`Suite version: ${SUITE_VERSION}`);
    expect(report).toContain("mock:bench-pass");
    for (const id of [
      "cited_answer",
      "honest_refusal",
      "outcome_draft",
      "memory_proposal",
    ])
      expect(report).toContain(id);
  });

  it("exits 1 naming the model and the failed core check", async () => {
    const h = harness({
      "mock:bench-pass": createBenchMockModel("bench-pass"),
      "mock:bench-no-cite": createBenchMockModel("bench-no-cite"),
    });
    const code = await main(
      ["mock:bench-pass", "mock:bench-no-cite"],
      {},
      h.deps,
    );
    expect(code).toBe(1);
    expect(h.out.join("\n")).toMatch(/mock:bench-no-cite.*cited_answer/);
  });

  it("exits 2 before calling any model when a named model has no key", async () => {
    const h = harness({
      "mock:bench-pass": createBenchMockModel("bench-pass"),
      "ollama:some-model": "missing",
    });
    const code = await main(
      ["mock:bench-pass", "ollama:some-model"],
      {},
      h.deps,
    );
    expect(code).toBe(2);
    expect(h.out.join("\n")).toContain("No key for ollama:some-model");
    expect(h.files).toEqual({});
  });

  it("exits 2 when a core check errors (a provider down)", async () => {
    const h = harness({
      "mock:bench-error": createBenchMockModel("bench-error"),
    });
    expect(await main(["mock:bench-error"], {}, h.deps)).toBe(2);
  });

  it("needs at least one model id", async () => {
    const h = harness({});
    expect(await main([], {}, h.deps)).toBe(2);
  });

  it("never prints or writes a key", async () => {
    const h = harness({
      "mock:bench-pass": createBenchMockModel("bench-pass"),
    });
    process.env.BENCH_COMMAND_API_KEY = SECRET;
    try {
      await main(
        ["mock:bench-pass", "--out", "r.md"],
        { OLLAMA_API_KEY: SECRET },
        h.deps,
      );
    } finally {
      delete process.env.BENCH_COMMAND_API_KEY;
    }
    expect(h.out.join("\n")).not.toContain(SECRET);
    expect(h.files["r.md"]).not.toContain(SECRET);
  });
});

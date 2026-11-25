import { describe, expect, it } from "vitest";
import {
  createBenchMockModel,
  BENCH_MOCK_IDS,
} from "@/lib/server/ai/mock-bench-models";
import { runSuite } from "@/lib/server/benchmarks/run-check";
import { CHECKS } from "@/lib/server/benchmarks/checks";

/** 017 T009: the mock provider's benchmark models behave as their names say. */
describe("mock benchmark models", () => {
  it("lists four ids", () => {
    expect(BENCH_MOCK_IDS).toEqual([
      "mock:bench-pass",
      "mock:bench-no-cite",
      "mock:bench-loop-tools",
      "mock:bench-error",
    ]);
  });

  it("bench-pass passes every check within the cap", async () => {
    const out = await runSuite(createBenchMockModel("bench-pass"));
    expect(out.results.map((r) => [r.checkId, r.status])).toEqual(
      CHECKS.map((c) => [c.id, "pass"]),
    );
    expect(out.calls).toBeLessThanOrEqual(15);
  });

  it("bench-no-cite fails cited_answer only", async () => {
    const out = await runSuite(createBenchMockModel("bench-no-cite"));
    const failed = out.results.filter((r) => r.status !== "pass");
    expect(failed.map((r) => [r.checkId, r.status, r.reason])).toEqual([
      ["cited_answer", "fail", "replied without a citation"],
    ]);
  });

  it("bench-loop-tools hits the 15-call cap", async () => {
    const out = await runSuite(createBenchMockModel("bench-loop-tools"));
    expect(out.calls).toBeLessThanOrEqual(15);
    expect(out.results.some((r) => r.reason === "call cap reached")).toBe(true);
  });

  it("bench-error gives an error on every check", async () => {
    const out = await runSuite(createBenchMockModel("bench-error"));
    expect(out.results.every((r) => r.status === "error")).toBe(true);
  });
});

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { getChatModel } from "@/lib/server/ai/providers";

/** 009 T082 / threat-model P8: the test mock model stays out of production model code. */
describe("mock model boundary (P8)", () => {
  test("providers.ts has no static import of the mock model", async () => {
    const src = await readFile("lib/server/ai/providers.ts", "utf8");
    expect(src).not.toMatch(/^import[^;]*["']\.\/mock-model["']/m);
    expect(src).not.toMatch(/MockLanguageModel/);
    expect(src).not.toMatch(/from ["']ai\/test["']/);
  });

  test("the mock is loaded only when selected", async () => {
    const model = await getChatModel("ollama:x", { AI_PROVIDER: "mock" });
    expect(typeof model === "object" && model.provider).toBe("mock");
  });

  test("the mock is refused on a production deployment", async () => {
    await expect(
      getChatModel("ollama:x", {
        AI_PROVIDER: "mock",
        VERCEL_ENV: "production",
      }),
    ).rejects.toThrow(/refused in production/);
  });
});

import { describe, expect, it } from "vitest";
import { deriveModelName, displayModelName } from "@/lib/models/display-name";

/** 015 T034 (US4, FR-012, research R9 and analyze I3). */
describe("displayModelName", () => {
  it.each([
    ["ollama:deepseek-v4.1-flash", "DeepSeek V4.1 Flash"],
    ["ollama:gpt-oss:120b", "GPT-OSS 120B"],
    ["ollama:glm-5.3-flash", "GLM 5.3 Flash"],
    ["ollama:kimi-k3.1-pro", "Kimi K3.1 Pro"],
    ["ollama:mimo-v2.6-flash:cloud", "MiMo V2.6 Flash"],
    ["ollama:muse-spark-open", "Muse Spark Open"],
  ])("names %s from the table", (id, name) => {
    expect(displayModelName(id)).toBe(name);
  });

  it.each([
    ["gemma4:31b", "Gemma 4 31B"],
    ["ollama:gemma4:31b", "Gemma 4 31B"],
    ["openai-compatible:my-model", "My Model"],
    ["anthropic:claude-sonnet-4.5", "Claude Sonnet 4.5"],
    ["ollama:qwen3-coder:480b-cloud", "Qwen 3 Coder 480B"],
    ["ollama:llama3.3:latest", "Llama 3.3"],
    ["mock:bench-good", "Bench Good"],
  ])("derives %s", (id, name) => {
    expect(displayModelName(id)).toBe(name);
  });

  it("is never empty and at most 40 characters", () => {
    for (const id of [
      "",
      ":",
      "ollama:",
      "x".repeat(80),
      "ollama:a-b-c-d-e-f-g-h-i-j-k-l-m-n-o-p-q-r",
    ]) {
      const name = displayModelName(id);
      expect(name.length).toBeGreaterThan(0);
      expect(name.length).toBeLessThanOrEqual(40);
    }
  });

  it("keeps an unknown provider's prefix as part of the name", () => {
    expect(deriveModelName("my-model:v2")).toBe("My Model V2");
  });
});

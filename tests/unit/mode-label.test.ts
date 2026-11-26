import { describe, expect, it } from "vitest";
import { chatModeLabel } from "@/lib/chat/mode-label";

/** 015 T035 (US4, SC-004): the chat names the model, not its id. */
describe("chatModeLabel", () => {
  it("names the model by its display name", () => {
    expect(chatModeLabel(true, "ollama:deepseek-v4.1-flash")).toBe(
      "Live · DeepSeek V4.1 Flash",
    );
    expect(chatModeLabel(true, "anthropic:claude-sonnet-4.5")).toBe(
      "Live · Claude Sonnet 4.5",
    );
  });

  it("never shows a raw id", () => {
    for (const id of [
      "ollama:gpt-oss:120b",
      "openai-compatible:my-model",
      "mock:bench-pass",
    ])
      expect(chatModeLabel(true, id)).not.toContain(":");
  });

  it("shows the mode alone without a model, for the test mock, or with demo data", () => {
    expect(chatModeLabel(true)).toBe("Live");
    expect(chatModeLabel(true, "mock")).toBe("Live");
    expect(chatModeLabel(false, "ollama:deepseek-v4.1-flash")).toBe(
      "Demo data",
    );
  });
});

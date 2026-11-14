import { describe, expect, test } from "vitest";
import { chatErrorText } from "@/lib/chat/chat-error";

/**
 * 009 S-V6 (contracts/security-checks.md "Rate limit reached"): the chat screen shows the
 * limit message the server sends, not a generic failure. The AI SDK puts the response body
 * in the error's message, so these inputs are the route's JSON bodies.
 */
const body = (code: string, message?: string) =>
  JSON.stringify({ error: { code, message } });

describe("chat error text (009 S-V6)", () => {
  test("the reply limit reads as the server's limit message", () => {
    expect(
      chatErrorText(
        body(
          "rate_limited",
          "You've hit the limit for replies. Try again in 7 min.",
        ),
      ),
    ).toBe("You've hit the limit for replies. Try again in 7 min.");
  });

  test("a limit body without the fixed sentence falls back to a plain limit message", () => {
    // Only the contract's sentence is shown; anything else never reaches the screen.
    expect(chatErrorText(body("rate_limited", "<b>pwned</b>"))).toBe(
      "You've hit the chat limit. Try again in a few minutes.",
    );
    expect(chatErrorText(body("rate_limited"))).toBe(
      "You've hit the chat limit. Try again in a few minutes.",
    );
  });

  test("the existing messages stay as they were", () => {
    expect(chatErrorText(body("provider_not_configured", "x"))).toBe(
      "Add a model key (OLLAMA_API_KEY) in your deployment settings to chat.",
    );
    expect(chatErrorText(body("unauthorized", "Sign in to continue."))).toBe(
      "Your session expired. Sign in again.",
    );
  });

  test("anything else, including a non-JSON error, is a generic failure", () => {
    expect(chatErrorText(body("internal", "boom"))).toBe(
      "The response failed. Try again.",
    );
    expect(chatErrorText("Failed to fetch the chat response.")).toBe(
      "The response failed. Try again.",
    );
    expect(chatErrorText("")).toBe("The response failed. Try again.");
  });

  test("a plain-text error naming a known code still maps (older behaviour)", () => {
    expect(chatErrorText("provider_not_configured")).toBe(
      "Add a model key (OLLAMA_API_KEY) in your deployment settings to chat.",
    );
    expect(chatErrorText("unauthorized")).toBe(
      "Your session expired. Sign in again.",
    );
  });
});

describe("chat error text: edge cases (review)", () => {
  test("a structured error with an unknown code is generic, whatever its text says", () => {
    expect(chatErrorText(body("internal", "upstream said unauthorized"))).toBe(
      "The response failed. Try again.",
    );
    expect(chatErrorText(body("internal", "provider_not_configured?"))).toBe(
      "The response failed. Try again.",
    );
  });

  test("a non-JSON error that names rate_limited still reads as the limit", () => {
    expect(chatErrorText("429 rate_limited")).toBe(
      "You've hit the chat limit. Try again in a few minutes.",
    );
  });
});

describe("chat error text: guards (review)", () => {
  test("a code named like an object property is generic, not a crash", () => {
    for (const code of [
      "toString",
      "constructor",
      "__proto__",
      "hasOwnProperty",
    ])
      expect(chatErrorText(body(code, "x")), code).toBe(
        "The response failed. Try again.",
      );
  });

  test("every limit message the server can send is shown as sent", async () => {
    const { rateLimitMessage } = await import("@/lib/server/rate-limit");
    const actions = [
      "chat_reply",
      "tool_execution",
      "source_ingest",
      "oauth_sign_in",
      "scheduled_run",
      "schedule_proposal",
      "webhook_test",
    ] as const;
    for (const action of actions)
      for (const seconds of [30, 300, 3600]) {
        const sent = rateLimitMessage(action, seconds);
        expect(chatErrorText(body("rate_limited", sent)), sent).toBe(sent);
      }
  });
});

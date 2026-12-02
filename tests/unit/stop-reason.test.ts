import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { stopReasonOf, stopText } from "@/lib/chat/stop-reason";
import type { Message } from "@/lib/types";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/actions/artifacts", () => ({}));

/** #83: a stopped reply says what stopped it. */
describe("stopReasonOf", () => {
  it("a time limit, also inside a combined signal", async () => {
    const own = new AbortController();
    const signal = AbortSignal.any([own.signal, AbortSignal.timeout(1)]);
    await new Promise((r) => setTimeout(r, 20));
    expect(stopReasonOf(signal)).toBe("time_limit");
    expect(stopReasonOf(AbortSignal.timeout(0))).toBeUndefined(); // not yet
  });
  it("a request that went away", () => {
    const own = new AbortController();
    const signal = AbortSignal.any([own.signal, AbortSignal.timeout(60_000)]);
    own.abort();
    expect(stopReasonOf(signal)).toBe("disconnected");
  });
  it("nothing while it runs", () => {
    expect(stopReasonOf(new AbortController().signal)).toBeUndefined();
  });
});

describe("stopText", () => {
  it.each([
    [undefined, true, "Response stopped."],
    [undefined, false, "Response stopped."],
    [
      "time_limit",
      true,
      "Stopped after about 5 minutes, the longest a reply may take. Try a shorter request or a faster model.",
    ],
    [
      "time_limit",
      false,
      "Stopped after about 5 minutes, the longest a reply may take, before any text was written. Try a shorter request or a faster model.",
    ],
    ["disconnected", true, "Stopped: the page closed or lost its connection."],
    [
      "disconnected",
      false,
      "Stopped: the page closed or lost its connection before any text was written.",
    ],
  ] as const)("%s, wrote %s", (reason, wrote, want) => {
    expect(stopText(reason, wrote)).toBe(want);
  });
});

describe("the reply shows it", async () => {
  const { MessageItem } = await import("@/components/chat/message-item");
  const reply = (text: string, extra: object): Message =>
    ({
      id: "m1",
      role: "assistant",
      parts: text ? [{ type: "text", text }] : [],
      metadata: {
        grounded: false,
        invalidMarkers: [],
        model: "m",
        status: "stopped",
        createdAt: "2026-12-02T00:00:00.000Z",
        ...extra,
      },
    }) as Message;
  const html = (m: Message) =>
    renderToStaticMarkup(
      createElement(MessageItem, {
        message: m,
        persona: {
          id: "p",
          name: "Ana",
          identity: "",
          avatar: { kind: "initials" },
          accent: "#1f5f8b",
        } as never,
        streaming: false,
        toolCalls: [],
        onDecide: () => {},
        onCitation: () => {},
        onContext: () => {},
      }),
    );
  it("the time limit, after the partial text it keeps", () => {
    const out = html(reply("Partial answer", { stopReason: "time_limit" }));
    expect(out).toContain("Partial answer");
    expect(out).toContain("Stopped after about 5 minutes");
    expect(out).not.toContain("Response stopped.");
  });
  it("a lost connection, with no text", () => {
    const out = html(reply("", { stopReason: "disconnected" }));
    expect(out).toContain(
      "Stopped: the page closed or lost its connection before any text was written.",
    );
  });
  it("no reason recorded (older replies, and direct chat): as before", () => {
    expect(html(reply("Partial", {}))).toContain("Response stopped.");
  });
});

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MessageItem } from "@/components/chat/message-item";
import { mockData } from "@/lib/mock-data";
import type { Message, ToolCall } from "@/lib/types";

/**
 * R6 (R3 carry-over, live check): a reply's parts render in order, so text before a
 * tool call sits above its card and the answer after it below; no empty bubble shows
 * while a card waits for approval.
 */
const persona = Object.values(mockData.personas)[0].persona;
const call = (status: ToolCall["status"]): ToolCall => ({
  id: "c1:t1",
  approvalId: "ap1",
  personaId: persona.id,
  toolName: "lookup_note",
  sourceName: "Fake notes",
  kind: "read",
  args: { title: "Harbor schedule" },
  status,
});
const message = (parts: Message["parts"], status = "complete"): Message =>
  ({
    id: "m1",
    role: "assistant",
    metadata: {
      createdAt: "2026-11-08T10:15:00.000Z",
      status,
      grounded: false,
      invalidMarkers: [],
      model: "mock",
    },
    parts,
  }) as unknown as Message;

const render = (m: Message, calls: ToolCall[], streaming = false) =>
  renderToStaticMarkup(
    h(MessageItem, {
      message: m,
      persona,
      toolCalls: calls,
      streaming,
      onDecide: () => {},
      onCitation: () => {},
      onContext: () => {},
    }),
  );

describe("message parts in order (R3 carry-over)", () => {
  it("text before the tool call, then the card, then the answer", () => {
    const html = render(
      message([
        { type: "text", text: "Let me check the notes." },
        { type: "tool-call", toolCallId: "c1:t1" },
        { type: "text", text: "The ferry leaves at 07:40." },
      ]),
      [call("completed")],
    );
    const before = html.indexOf("Let me check the notes.");
    const card = html.indexOf("lookup_note");
    const after = html.indexOf("The ferry leaves at 07:40.");
    expect(before).toBeGreaterThan(-1);
    expect(before).toBeLessThan(card);
    expect(card).toBeLessThan(after);
  });

  it("no empty bubble while a card waits for approval", () => {
    const html = render(message([{ type: "tool-call", toolCallId: "c1:t1" }]), [
      call("pending"),
    ]);
    expect(html).toContain("lookup_note");
    expect(html).not.toMatch(/data-slot="bubble"/);
  });

  it("while streaming with nothing written yet, the status shows in a bubble", () => {
    const html = render(message([], "complete"), [], true);
    expect(html).toContain("Thinking…");
  });

  it("a personal reply (it proposed a memory) says it's from the conversation, not 'Not grounded'", () => {
    const personal = render(
      message([
        { type: "text", text: "Noted, you prefer tide tables." },
        {
          type: "data-memory-proposal",
          data: {
            memoryId: "mem1",
            text: "Prefers tide tables.",
            status: "proposed",
            originKind: "message",
          },
        } as unknown as Message["parts"][number],
      ]),
      [],
    );
    expect(personal).toContain("From your conversation, not from this persona");
    expect(personal).not.toContain("Not grounded");
    const factual = render(
      message([{ type: "text", text: "I don't know." }]),
      [],
    );
    expect(factual).toContain("Not grounded in this persona");
  });

  it("a memory deleted after it was saved shows a deleted state on its card", () => {
    const html = render(
      message([
        {
          type: "data-memory-proposal",
          data: {
            memoryId: "mem2",
            text: "Prefers tide tables.",
            status: "deleted",
            originKind: "message",
          },
        } as unknown as Message["parts"][number],
      ]),
      [],
    );
    expect(html).toContain("Saved, then deleted in the Memory tab");
    expect(html).not.toContain("Saved to memory. Edit or delete");
  });
});

describe("021 FR-019: the banner reads text parts apart", () => {
  const taken = (parts: Message["parts"]) => {
    const m = message(parts);
    return {
      ...m,
      metadata: {
        ...m.metadata,
        refusal: false,
        uptake: {
          turn: "t-4f1a09c2b7d3e816",
          messageId: "m0",
          quote: "q",
          move: "clarify" as const,
          restatement: "r",
          supported: true,
        },
      },
    };
  };
  const card = { type: "tool-call" as const, toolCallId: "c1:t1" };
  const banner = "knowledge doesn’t cover this";
  it("hidden above questions only; the small line stays", () => {
    const html = render(taken([{ type: "text", text: "Why?" }]), []);
    expect(html).not.toContain(banner);
    expect(html).toContain("Not grounded in this persona’s knowledge");
  });
  it("shown when a part before a tool call states something", () => {
    const html = render(
      taken([
        { type: "text", text: "It was 1923" },
        card,
        { type: "text", text: "Why?" },
      ]),
      [call("completed")],
    );
    expect(html).toContain(banner);
  });
});

describe("021: a label is part of the reply it is about", () => {
  const html = renderToStaticMarkup(
    h(MessageItem, {
      message: message([{ type: "text", text: "The body." }]),
      persona,
      toolCalls: [],
      streaming: false,
      note: h("p", null, "Challenges it"),
      onDecide: () => {},
      onCitation: () => {},
      onContext: () => {},
    }),
  );
  it("under the name and above the words, so it can't read as the reply before", () => {
    const at = (t: string) => html.indexOf(t);
    expect(at(persona.name)).toBeGreaterThan(-1);
    expect(at("Challenges it")).toBeGreaterThan(at('class="message-name"'));
    expect(at("The body.")).toBeGreaterThan(at("Challenges it"));
    expect(html.match(/Challenges it/g)).toHaveLength(1);
  });
  it("above the status of a reply with no text", () => {
    const stopped = renderToStaticMarkup(
      h(MessageItem, {
        message: message([], "stopped"),
        persona,
        toolCalls: [],
        streaming: false,
        note: h("p", null, "Challenges it"),
        onDecide: () => {},
        onCitation: () => {},
        onContext: () => {},
      }),
    );
    expect(stopped).toContain("Challenges it");
    expect(stopped.indexOf("Response stopped.")).toBeGreaterThan(
      stopped.indexOf("Challenges it"),
    );
  });
  it("nothing when there is none", () => {
    expect(render(message([{ type: "text", text: "x" }]), [])).not.toContain(
      "Challenges it",
    );
  });
});

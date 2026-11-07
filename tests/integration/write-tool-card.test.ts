import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ToolCallCard } from "@/components/chat/tool-call-card";
import { toolCallsFromMessages } from "@/lib/chat/tool-view";
import type { PersonaUIMessage } from "@/lib/chat/types";
import { mockData } from "@/lib/mock-data";
import type { ToolCall } from "@/lib/types";

/**
 * R11 (owner review of #31): every approval card for a tool that isn't read-only warns
 * that it can change data, including "unknown" tools, which are enableable since R11. Tested
 * through the real path, from the AI SDK approval part to the card.
 */
const persona = Object.values(mockData.personas)[0].persona;
const WARNING = /This can change data in Fake notes/;

function cardFor(kind: "read" | "write" | "unknown") {
  const message = {
    id: "a1",
    role: "assistant",
    parts: [
      {
        type: "dynamic-tool",
        toolName: "fake_notes__create_note",
        toolCallId: "t1",
        input: { title: "Harbor schedule", body: "Ferry at 07:40." },
        state: "approval-requested",
        approval: {
          id: "ap1",
          descriptor: {
            personaId: persona.id,
            personaName: persona.name,
            toolName: "create_note",
            toolSourceName: "Fake notes",
            kind,
          },
        },
      },
    ],
  } as unknown as PersonaUIMessage;
  const [call] = toolCallsFromMessages([message], {
    conversationId: "c1",
    personaId: persona.id,
  });
  return renderToStaticMarkup(
    h(ToolCallCard, { call, persona, onDecide: () => {} }),
  );
}

describe("write warning on approval cards (R11)", () => {
  it.each(["write", "unknown"] as const)(
    "a pending %s tool card warns that it can change data",
    (kind) => {
      expect(cardFor(kind)).toMatch(WARNING);
    },
  );

  it("a pending read tool card has no write warning", () => {
    expect(cardFor("read")).not.toMatch(WARNING);
  });

  it("the card itself warns for any kind that isn't read, not only 'write'", () => {
    const call = {
      id: "c1:t1",
      approvalId: "ap1",
      personaId: persona.id,
      toolName: "create_note",
      sourceName: "Fake notes",
      kind: "unknown",
      args: { title: "x" },
      status: "pending",
    } as unknown as ToolCall;
    expect(
      renderToStaticMarkup(
        h(ToolCallCard, { call, persona, onDecide: () => {} }),
      ),
    ).toMatch(WARNING);
  });
});

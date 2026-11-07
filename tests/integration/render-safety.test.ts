import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { MessageItem } from "@/components/chat/message-item";
import { ToolCallCard } from "@/components/chat/tool-call-card";
import { PersonaContextPanel } from "@/components/persona-context-panel";
import { mockData } from "@/lib/mock-data";
import type { CitationDTO, Message, ToolCall } from "@/lib/types";

/**
 * 009 T087 / threat-model I6 (FR-019b): model output, tool results, passages and memory
 * proposals render as text. A hostile payload produces no script element, no event
 * handler attribute and no javascript:/data: link.
 */
const PAYLOADS = [
  `<script>alert("x")</script>`,
  `<img src=x onerror="alert(1)">`,
  `<a href="javascript:alert(1)">click</a>`,
  `<a href="data:text/html,<script>alert(1)</script>">data</a>`,
  `[link](javascript:alert(1))`,
  `<svg onload="alert(1)"></svg>`,
].join(" ");

/**
 * Fails if the markup contains anything a browser would execute or follow unsafely.
 * Parses the HTML, so escaped text inside attribute values (aria-label etc.) is
 * correctly treated as text.
 */
function expectInert(html: string) {
  const { document } = parseHTML(
    `<!doctype html><html><body>${html}</body></html>`,
  );
  const all = Array.from(document.querySelectorAll("*")) as Element[];
  for (const el of all) {
    const tag = el.tagName.toLowerCase();
    expect(["script", "iframe", "object", "embed"], `<${tag}>`).not.toContain(
      tag,
    );
    for (const attr of Array.from(el.attributes) as Attr[]) {
      expect(attr.name, `<${tag} ${attr.name}>`).not.toMatch(/^on/i);
      if (
        ["href", "src", "action", "formaction", "xlink:href"].includes(
          attr.name,
        )
      )
        expect(attr.value.trim(), `<${tag} ${attr.name}>`).not.toMatch(
          /^(javascript|data|vbscript):/i,
        );
    }
    if (tag === "img")
      expect(el.getAttribute("src"), "<img> from content").not.toBe("x");
  }
}

const personaData = Object.values(mockData.personas)[0];
const persona = personaData.persona;

const citation: CitationDTO = {
  citationId: "c1",
  n: "1",
  kind: "passage",
  sourceId: "s1",
  sourceTitle: `Notes ${PAYLOADS}`,
  sourceKind: "markdown",
  location: `Intro ${PAYLOADS}`,
  passage: `Passage ${PAYLOADS}`,
  contextBefore: PAYLOADS,
  contextAfter: PAYLOADS,
  sourceVersion: 1,
  status: "current",
  conversationId: "conv",
  messageId: "m1",
  liveChunkAvailable: false,
};

describe("safe rendering of untrusted content (I6)", () => {
  it("a reply with hostile text, a citation and a memory proposal renders inert", () => {
    const message: Message = {
      id: "m1",
      role: "assistant",
      metadata: {
        grounded: true,
        invalidMarkers: [],
        model: "mock:mock",
        status: "complete",
        createdAt: new Date().toISOString(),
      },
      parts: [
        { type: "text", text: `Here you go ${PAYLOADS} [1]` },
        { type: "data-citation", data: citation },
        {
          type: "data-memory-proposal",
          data: {
            memoryId: "mem1",
            text: `Prefers ${PAYLOADS}`,
            status: "proposed",
            originKind: "passage",
            originLabel: `Doc ${PAYLOADS}`,
            originExcerpt: `Remember ${PAYLOADS}`,
          },
        },
      ],
    };
    const html = renderToStaticMarkup(
      h(MessageItem, {
        message,
        persona,
        streaming: false,
        toolCalls: [],
        onDecide: () => {},
        onCitation: () => {},
        onContext: () => {},
      }),
    );
    expect(html).toContain("Here you go");
    expect(html).toContain("&lt;script&gt;");
    expectInert(html);
  });

  it("a tool card with hostile arguments, result and error renders inert", () => {
    for (const status of ["pending", "completed", "failed"] as const) {
      const call: ToolCall = {
        id: "t1",
        approvalId: "a1",
        personaId: persona.id,
        personaName: `Wren ${PAYLOADS}`,
        toolName: `lookup ${PAYLOADS}`,
        sourceName: `Src ${PAYLOADS}`,
        kind: "read",
        args: { title: PAYLOADS },
        status,
        result: { content: PAYLOADS },
        error: PAYLOADS,
      };
      expectInert(
        renderToStaticMarkup(
          h(ToolCallCard, { call, persona, onDecide: () => {} }),
        ),
      );
    }
  });

  it("the citation panel renders a hostile passage inert", () => {
    const html = renderToStaticMarkup(
      h(PersonaContextPanel, {
        data: personaData,
        citation,
        onClose: () => {},
        onCitation: () => {},
        onBack: () => {},
        onEdit: () => {},
      }),
    );
    expect(html).toContain("Passage");
    expectInert(html);
  });
});

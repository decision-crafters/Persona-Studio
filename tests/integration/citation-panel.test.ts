import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PersonaContextPanel } from "@/components/persona-context-panel";
import { mockData } from "@/lib/mock-data";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

/** What the source panel tells the owner about a citation (001 FR-013). */
const data = Object.values(mockData.personas)[0];
const citation = (o: object) => ({
  citationId: "c1",
  n: "T1",
  kind: "tool_result",
  sourceTitle: "lookup_note · Fake notes",
  sourceKind: "tool",
  location: "Tool result",
  passage: "The ferry leaves at 07:40.",
  status: "current",
  conversationId: "v",
  messageId: "m",
  liveChunkAvailable: false,
  ...o,
});
const html = (o: object) =>
  renderToStaticMarkup(
    h(
      PersonaContextPanel as never,
      {
        data,
        citation: citation(o),
        onClose() {},
        onBack() {},
        onCitation() {},
      } as never,
    ),
  );

describe("the source panel", () => {
  it("says a tool result is what the tool returned then, and not that it was removed", () => {
    const t = html({});
    expect(t).toContain("What the tool returned at the time");
    expect(t).not.toContain("was removed");
    expect(t).toContain("07:40");
  });
  it("doesn't say that of a passage", () => {
    const t = html({ kind: "passage", n: "1", sourceKind: "text" });
    expect(t).not.toContain("What the tool returned");
    expect(t).not.toContain("was removed");
  });
  it("still says when a knowledge source was removed or updated", () => {
    const p = { kind: "passage", n: "1", sourceKind: "text" };
    expect(html({ ...p, status: "removed" })).toContain(
      "This source was removed",
    );
    expect(html({ ...p, status: "changed" })).toContain(
      "Source updated since this answer",
    );
  });
});

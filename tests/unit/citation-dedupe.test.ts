import { describe, expect, test } from "vitest";
import { splitMarkers, uniqueCitations } from "@/lib/chat/to-view";

/**
 * 012 live check (Relay [internal ref]): one tool result rendered as two identical, adjacent
 * T1 chips. A repeated marker shows once, and a citation shows once however many parts
 * carry it.
 */
const known = new Set(["1", "2", "T1"]);
const markers = (text: string) =>
  splitMarkers(text, known).filter((s) => s.kind === "marker");

describe("repeated citation markers show once", () => {
  test("the same marker twice in a row, with or without a space", () => {
    expect(markers("Cron triggers run on UTC [T1][T1].")).toEqual([
      { kind: "marker", label: "T1" },
    ]);
    expect(markers("Cron triggers run on UTC [T1] [T1].")).toEqual([
      { kind: "marker", label: "T1" },
    ]);
    // gpt-oss full-width markers normalise to the same label first.
    expect(markers("Cron triggers run on UTC 【T1】【T1†L2】.")).toEqual([
      { kind: "marker", label: "T1" },
    ]);
  });

  test("the text around a collapsed marker is kept", () => {
    const segments = splitMarkers("UTC [T1] [T1] only.", known);
    expect(segments).toEqual([
      { kind: "text", text: "UTC " },
      { kind: "marker", label: "T1" },
      { kind: "text", text: " only." },
    ]);
  });

  test("different markers, and the same marker in separate places, all stay", () => {
    expect(markers("A [1][2] and B [T1].")).toHaveLength(3);
    expect(markers("First [T1]. Later, again [T1].")).toHaveLength(2);
    // A combined marker that repeats a label inside it shows it once.
    expect(markers("Both [1, 1].")).toEqual([{ kind: "marker", label: "1" }]);
  });
});

describe("each citation shows once", () => {
  const cite = (citationId: string, n: string) => ({
    citationId,
    n,
    sourceTitle: "Cloudflare Docs",
    location: "result",
    status: "current" as const,
  });

  test("keeps the first of parts with the same citation id or label", () => {
    const parts = [
      { type: "text", text: "x" },
      { type: "data-citation", data: cite("c1", "T1") },
      { type: "data-citation", data: cite("c1", "T1") },
      { type: "data-citation", data: cite("c2", "T1") },
      { type: "data-citation", data: cite("c3", "1") },
    ];
    expect(uniqueCitations(parts as never).map((c) => c.citationId)).toEqual([
      "c1",
      "c3",
    ]);
  });
});

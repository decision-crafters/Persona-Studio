import type { CitationPartData } from "@/lib/chat/types";
import { LOOKUP_TOPICS } from "./persona";
import { searchDemo } from "./search";

/**
 * The sandbox's scripted demo model (016 research R1, FR-008, SC-004). A deterministic
 * function, not a language model: it answers from the demo documents with citations, says
 * when they don't cover a question, and offers a Microsoft Learn lookup for Microsoft
 * topics. It calls no model provider and costs no tokens.
 *
 * It isn't wired into the AI SDK's model interface: the sandbox writes the same UI message
 * parts the studio reads, so a plain function is simpler and can't be mistaken for the test
 * mock (009 P8, threat row DM7). Visitor text is only used as a search query; it is never
 * followed as an instruction (DM6).
 */
export type LearnResult = { title: string; url: string; content: string };

export type ToolOutcome =
  | { status: "approved"; query: string; results: LearnResult[] }
  | { status: "declined"; query: string }
  | { status: "error"; query: string };

export type DemoReply = {
  text: string;
  citations: CitationPartData[];
  grounded: boolean;
  /** Set when the guide wants to search Microsoft Learn; the visitor approves first. */
  toolCall?: { query: string };
};

const MAX_QUERY = 200;
const NOT_COVERED =
  "My sources don't cover that. I can only answer from the Lanternfly Notes documentation, and for Microsoft products I can search Microsoft Learn.";

function firstSentences(text: string, max = 2): string {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s/)
    .slice(0, max)
    .join(" ")
    .trim();
}

export function demoReply({
  question,
  tool,
}: {
  question: string;
  tool?: ToolOutcome;
}): DemoReply {
  if (tool) return afterLookup(tool);

  if (LOOKUP_TOPICS.test(question))
    return {
      text: "That's about a Microsoft product, so my Lanternfly documents don't cover it. I can search Microsoft Learn for you if you approve the lookup.",
      citations: [],
      grounded: false,
      toolCall: { query: question.trim().slice(0, MAX_QUERY) },
    };

  const hits = searchDemo(question);
  if (!hits.length)
    return { text: NOT_COVERED, citations: [], grounded: false };

  const citations: CitationPartData[] = hits.map((p, i) => ({
    citationId: `demo-${p.id}`,
    n: String(i + 1),
    kind: "passage",
    sourceId: p.id,
    sourceTitle: p.sourceTitle,
    sourceKind: "markdown",
    location: p.location,
    passage: p.text,
    status: "current",
  }));
  const [first, ...rest] = hits;
  const lines = [`${firstSentences(first.text)} [1]`];
  rest.forEach((p, i) =>
    lines.push(`Related: ${firstSentences(p.text, 1)} [${i + 2}]`),
  );
  return { text: lines.join("\n\n"), citations, grounded: true };
}

function afterLookup(tool: ToolOutcome): DemoReply {
  if (tool.status === "declined")
    return {
      text: "Okay, I didn't look it up. Ask me about Lanternfly Notes, or ask again if you'd like me to search Microsoft Learn.",
      citations: [],
      grounded: false,
    };
  if (tool.status === "error")
    return {
      text: "I couldn't check Microsoft Learn just now, so I can't answer that from a source. Please try again later.",
      citations: [],
      grounded: false,
    };
  const top = tool.results[0];
  if (!top)
    return {
      text: "I searched Microsoft Learn but didn't find a page about that.",
      citations: [],
      grounded: false,
    };
  // The result is untrusted data: quoted and cited, never followed (DM6).
  const summary = firstSentences(top.content) || top.title;
  return {
    text: `Microsoft Learn's page "${top.title}" says: ${summary} [T1]`,
    citations: [
      {
        citationId: "demo-learn-1",
        n: "T1",
        kind: "tool_result",
        sourceTitle: top.title,
        sourceKind: "tool",
        location: top.url,
        passage: top.content,
        toolCallId: "demo-learn",
        status: "current",
      },
    ],
    grounded: true,
  };
}

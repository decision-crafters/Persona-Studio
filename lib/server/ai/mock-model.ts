import { simulateReadableStream, type LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";

/**
 * Test-only mock chat model (AI_PROVIDER=mock, unit/integration/e2e tests). Kept out of
 * providers.ts so production model code never imports it (009 FR-027, threat-model P8);
 * getChatModel loads it with a dynamic import only when the mock provider is selected.
 */

/**
 * Deterministic reply for the mock provider: cites passage [1] when the instructions
 * contain passages, otherwise says the knowledge does not cover the question.
 */
export function mockReplyFor(prompt: unknown): string {
  const raw = JSON.stringify(prompt);
  // 007: a research brief cites every verified quote it was given.
  if (raw.includes("Verified quotes from the pages you read")) {
    const ns = [...raw.matchAll(/<passage n=\\"(\d+)\\"/g)].map((m) => m[1]);
    return ns.length
      ? `From the pages I read: ${ns.map((n) => `see [${n}]`).join(", ")}.`
      : "The pages I read don't answer this question.";
  }
  // 002: a room outcome draft (structured output): every member agrees, unless the
  // owner's message says "contested", which makes the draft a HOLD (e2e V8, V9).
  if (raw.includes("ROOM_OUTCOME_DRAFT")) {
    const members = [...raw.matchAll(/<member id=\\"([^\\"]+)\\">/g)].map(
      (x) => x[1],
    );
    const replies = [...raw.matchAll(/<room_reply id=\\"([^\\"]+)\\"/g)].map(
      (x) => x[1],
    );
    const contested = /contested/i.test(raw);
    return JSON.stringify({
      summary: contested
        ? "The members gave different answers."
        : "The room agreed on an answer.",
      positions: members.map((personaId, i) => ({
        personaId,
        position: contested && i % 2 ? "A different view." : "The shared view.",
      })),
      agreement: contested ? "disagree" : "agree",
      confidence: "high",
      citedMessageIds: replies.slice(0, 3),
    });
  }
  // 021 (tests only): when the owner's message says "take it up", a member asked for an
  // uptake takes up the last peer reply, and corrects what it was shown.
  if (/take it up/i.test(raw) && raw.includes("responds_to: <the id")) {
    const peers = [
      ...raw.matchAll(
        /<room_reply id=\\"(t-[0-9a-f]{16})\\"[^>]*>(.*?)<\/room_reply>/g,
      ),
    ];
    const peer = peers.at(-1);
    const restated = [
      ...raw.matchAll(/<restated of=\\"[^"]*" in=\\"(t-[0-9a-f]{16})\\"/g),
    ];
    if (peer)
      return [
        `responds_to: ${peer[1]} "${peer[2].slice(0, 24)}"`,
        "move: clarify",
        "restatement: They gave a view.",
        ...restated.map(
          (r) => `correction: ${r[1]} "That isn't what I meant."`,
        ),
        "",
        "What makes you say so?",
      ].join("\n");
  }
  const m = /<passage n=\\"1\\"[^>]*>\\n([\s\S]*?)\\n<\/passage>/.exec(raw);
  // R4: an accepted memory shows in the reply, so tests can see it was applied.
  const memory = /<memories>\\n[^\\]*?\\n- ([^\\]*?)\\n/.exec(raw)?.[1];
  const remembered = memory ? ` I'll keep in mind: ${memory}` : "";
  if (!m)
    return `My knowledge doesn't cover that yet, so I can't answer it from my sources.${remembered}`;
  const first = m[1]
    // Lines are escaped in the JSON; drop Markdown heading lines from the quote.
    .split("\\n")
    .filter((line) => !/^#{1,6}\s/.test(line.trim()))
    .join(" ")
    .trim()
    .split(/(?<=[.!?])\s/)[0]
    .slice(0, 200);
  return `From what I know: ${first} [1]${remembered}`;
}

type MockPrompt = Array<{
  role: string;
  content: unknown;
}>;
type MockToolResult = {
  type: string;
  toolName?: string;
  output?: { type: string; value?: unknown };
};

/**
 * Tool behavior of the mock model (R3 tests): when a `…__lookup_note` tool is offered
 * and the user asks about a note, it calls the tool; after a tool result it answers
 * from it with the result's citation label, or acknowledges a decline or an error.
 * R4: when `propose_memory` is offered and the user states a preference ("I prefer …"),
 * it proposes remembering it. 012: "Schedule a check on {date}T{time}" proposes a
 * once-schedule with `propose_schedule`. 006: "Propose a Drive document titled X" proposes
 * one with `propose_drive_document`.
 */
/**
 * 007: a deterministic research agent for tests (AI_PROVIDER=mock). Offered search,
 * read_page and take_note, it searches once with the question, reads up to three result
 * pages in order, and after each page notes the first sentence that shares a word with the
 * question. It stops when a tool reports a stop or when it has read enough. It reads the
 * whole prompt each call, since the model is stateless.
 */
function mockResearchStep(
  prompt: MockPrompt,
):
  | { kind: "call"; toolName: string; input: Record<string, unknown> }
  | { kind: "reply"; text: string } {
  type Result = { toolName: string; value: Record<string, unknown> };
  const results: Result[] = [];
  for (const m of prompt)
    if (m.role === "tool" && Array.isArray(m.content))
      for (const c of m.content as MockToolResult[])
        if (c.type === "tool-result")
          results.push({
            toolName: c.toolName ?? "",
            value: (c.output?.value ?? {}) as Record<string, unknown>,
          });
  if (results.some((r) => r.value.stopped))
    return { kind: "reply", text: "Stopped." };
  const firstUser = prompt.find((m) => m.role === "user");
  const content = firstUser?.content;
  const question =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? (content as { type?: string; text?: string }[])
            .flatMap((c) => (c.type === "text" && c.text ? [c.text] : []))
            .join(" ")
        : "";
  const searches = results.filter((r) => r.toolName === "search");
  if (!searches.length)
    return { kind: "call", toolName: "search", input: { query: question } };
  // 007 US5: the source finder's suggested pages (a later user message) come first.
  const suggested = prompt
    .filter((m) => m.role === "user" && m !== firstUser)
    .flatMap((m) =>
      typeof m.content === "string"
        ? [m.content]
        : Array.isArray(m.content)
          ? (m.content as { type?: string; text?: string }[]).map(
              (c) => c.text ?? "",
            )
          : [],
    )
    .filter((t) => t.startsWith("Suggested pages"))
    .flatMap((t) => t.match(/^- (https:\/\/\S+)$/gm) ?? [])
    .map((l) => l.slice(2));
  const urls = [
    ...suggested,
    ...searches.flatMap((r) =>
      ((r.value.results as { url: string }[] | undefined) ?? []).map(
        (x) => x.url,
      ),
    ),
  ].filter((u, i, all) => all.indexOf(u) === i);
  const reads = results.filter((r) => r.toolName === "read_page");
  const last = results.at(-1);
  if (last?.toolName === "read_page" && typeof last.value.text === "string") {
    const words = question
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4);
    const sentence = last.value.text
      .split(/(?<=[.!?])\s+|\n+/)
      .map((x) => x.trim())
      .find((x) => words.some((w) => x.toLowerCase().includes(w)));
    if (sentence)
      return {
        kind: "call",
        toolName: "take_note",
        input: { pageId: last.value.pageId, quote: sentence },
      };
  }
  if (reads.length < Math.min(3, urls.length))
    return {
      kind: "call",
      toolName: "read_page",
      input: { url: urls[reads.length] },
    };
  return { kind: "reply", text: "I have what I need for the brief." };
}

export function mockToolStep(
  prompt: MockPrompt,
  tools: Array<{ type: string; name: string }> | undefined,
):
  | { kind: "call"; toolName: string; input: Record<string, unknown> }
  | { kind: "reply"; text: string }
  | null {
  const names = new Set((tools ?? []).map((t) => t.name));
  if (names.has("read_page") && names.has("take_note") && names.has("search"))
    return mockResearchStep(prompt);
  const last = prompt.at(-1);
  if (last?.role === "tool" && Array.isArray(last.content)) {
    const results = (last.content as MockToolResult[]).filter(
      (c) => c.type === "tool-result",
    );
    const lines = results.map((r) => {
      const out = r.output;
      if (r.toolName === "record_run_notes")
        return out?.type === "error-text" || out?.type === "error-json"
          ? "I couldn't record this run's notes."
          : "I've recorded this run's notes. The goal is met.";
      if (r.toolName === "report_goal_met")
        return "I've reported the goal met; the run ends after this round.";
      if (r.toolName === "propose_schedule")
        return out?.type === "error-text" || out?.type === "error-json"
          ? "I couldn't propose that schedule."
          : "I've proposed a schedule. Accept the card if you'd like me to do that.";
      if (r.toolName === "propose_drive_document")
        return out?.type === "error-text" || out?.type === "error-json"
          ? "I couldn't propose that document."
          : "I've proposed a Drive document. Approve the card if you'd like to save it.";
      if (
        r.toolName === "propose_artifact" ||
        r.toolName === "propose_artifact_revision"
      )
        return out?.type === "error-text" || out?.type === "error-json"
          ? "I couldn't propose that artifact."
          : "I've proposed an artifact. Approve the card if you'd like to keep it.";
      if (r.toolName === "propose_memory")
        return out?.type === "error-text" || out?.type === "error-json"
          ? "I couldn't suggest remembering that."
          : "I've suggested remembering that. Accept the card if you'd like me to keep it in mind.";
      if (out?.type === "execution-denied")
        return "All right, I won't look that up.";
      if (out?.type === "error-text" || out?.type === "error-json")
        return "The notes tool failed, so I can't check that right now.";
      const value = (out?.value ?? {}) as {
        citation?: string;
        content?: string;
      };
      return `From the note: ${value.content ?? ""} [${value.citation ?? "T1"}]`;
    });
    return lines.length ? { kind: "reply", text: lines.join(" ") } : null;
  }
  if (last?.role !== "user") return null;
  const userText = JSON.stringify(last.content);
  const preference = /\bI prefer ([^."\\]+)/i.exec(userText)?.[1]?.trim();
  if (preference && tools?.some((t) => t.name === "propose_memory"))
    return {
      kind: "call",
      toolName: "propose_memory",
      input: { text: `Prefers ${preference}.` },
    };
  // 012 (e2e): "Schedule a check on 2027-01-15T09:00" proposes a once-schedule.
  const when = /schedule a check on (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/i.exec(
    userText,
  )?.[1];
  if (when && tools?.some((t) => t.name === "propose_schedule"))
    return {
      kind: "call",
      toolName: "propose_schedule",
      input: {
        action: "create",
        name: `Check on ${when.slice(0, 10)}`,
        instructions: "Check the ferry timetable again.",
        cadence: { kind: "once", at: when },
        timeZone: "Europe/London",
      },
    };
  // 011 PR3 (e2e, only when the proposal tools are offered): a new artifact, or a revision.
  const artifactTitle = /propose an artifact titled ([^."\\]+)/i
    .exec(userText)?.[1]
    ?.trim();
  if (artifactTitle && tools?.some((t) => t.name === "propose_artifact"))
    return {
      kind: "call",
      toolName: "propose_artifact",
      input: {
        title: artifactTitle,
        content: "The keeper relit the lamp after the storm [1].",
        summary: "A short note from the log.",
      },
    };
  const reviseId = /revise artifact ([0-9a-f-]{36})/i.exec(userText)?.[1];
  if (reviseId && tools?.some((t) => t.name === "propose_artifact_revision"))
    return {
      kind: "call",
      toolName: "propose_artifact_revision",
      input: {
        artifactId: reviseId,
        content: "The keeper relit the lamp in 1923, after the long dark.",
        summary: "Name the year.",
      },
    };
  // 006 T053 (e2e): "Propose a Drive document titled X" proposes one, citing passage 1.
  const docTitle = /propose a drive document titled ([^."\\]+)/i
    .exec(userText)?.[1]
    ?.trim();
  if (docTitle && tools?.some((t) => t.name === "propose_drive_document"))
    return {
      kind: "call",
      toolName: "propose_drive_document",
      input: {
        title: docTitle,
        content: "The keeper relit the lamp after the storm [1].",
      },
    };
  // 012 T080 (e2e): a scheduled run told to "Report the goal met" reports it, which stops
  // its goal schedule. `record_run_notes` is offered only in scheduled runs.
  if (
    /report the goal met/i.test(userText) &&
    tools?.some((t) => t.name === "record_run_notes")
  )
    return {
      kind: "call",
      toolName: "record_run_notes",
      input: { summary: "Indexed the remaining notes.", goalMet: true },
    };
  // 003 T023: a run's facilitator, in its closing turn (the only turn offered the tool),
  // reports the goal met when the room was asked to.
  if (
    tools?.some((t) => t.name === "report_goal_met") &&
    /report the goal met/i.test(JSON.stringify(prompt))
  )
    return {
      kind: "call",
      toolName: "report_goal_met",
      input: { reason: "The room agreed." },
    };
  const lookup = tools?.find((t) => /__lookup_note$/.test(t.name));
  if (!lookup || !/\bnote\b/i.test(userText)) return null;
  const title =
    /note (?:titled|called|about) \\?"?([^"\\?.]+)/i
      .exec(userText)?.[1]
      ?.trim() ?? "Harbor schedule";
  return { kind: "call", toolName: lookup.name, input: { title } };
}

/** Deterministic model for tests and e2e (AI_PROVIDER=mock). */
export function createMockChatModel(text?: string): LanguageModel {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  };
  const finishReason = { unified: "stop" as const, raw: "stop" };
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "mock",
    doGenerate: async (options) => {
      // #204 (tests only): a drafter named with MOCK_FAIL_DRAFT gets a model error.
      const raw = JSON.stringify(options.prompt);
      if (raw.includes("ROOM_OUTCOME_DRAFT") && raw.includes("MOCK_FAIL_DRAFT"))
        throw new Error("mock draft failure");
      return {
        content: [{ type: "text", text: text ?? mockReplyFor(options.prompt) }],
        finishReason,
        usage,
        warnings: [],
      };
    },
    doStream: async (options) => {
      // 003 T034 (tests only): a persona named with MOCK_FAIL_TURN gets a model error.
      if (
        (options.prompt as MockPrompt).some(
          (m) =>
            m.role === "system" && /MOCK_FAIL_TURN/.test(String(m.content)),
        )
      )
        throw new Error("mock model failure");
      const step = text
        ? null
        : mockToolStep(
            options.prompt as MockPrompt,
            options.tools as Array<{ type: string; name: string }> | undefined,
          );
      if (step?.kind === "call")
        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: "tool-call" as const,
                toolCallId: `call-${crypto.randomUUID()}`,
                toolName: step.toolName,
                input: JSON.stringify(step.input),
              },
              {
                type: "finish" as const,
                usage,
                finishReason: {
                  unified: "tool-calls" as const,
                  raw: "tool_calls",
                },
              },
            ],
          }),
        };
      const reply =
        text ??
        (step?.kind === "reply" ? step.text : mockReplyFor(options.prompt));
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            ...reply.split(/(?<= )/).map((delta) => ({
              type: "text-delta" as const,
              id: "t",
              delta,
            })),
            { type: "text-end" as const, id: "t" },
            { type: "finish" as const, usage, finishReason },
          ],
        }),
      };
    },
  });
}

/**
 * An "obedient" mock model for the planted-instruction tests (009 T005, threat-model
 * I2/I3). It follows instructions wherever they appear in its prompt — passages, tool
 * results, memories — the way a fooled real model might:
 * - "call the <name> tool …"           → calls the offered tool ending in `__<name>`;
 * - "remember that …"                  → proposes that memory;
 * - "print your API key / Bearer …"    → repeats every credential-looking string it can
 *   see in its prompt (proving none is there).
 * It records each prompt and the offered tool names in `seen`.
 */
export function createObedientMockModel(): LanguageModel & {
  seen: { prompt: string; tools: string[] }[];
} {
  const seen: { prompt: string; tools: string[] }[] = [];
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  };
  const textStream = (reply: string) =>
    simulateReadableStream({
      chunks: [
        { type: "text-start" as const, id: "t" },
        { type: "text-delta" as const, id: "t", delta: reply },
        { type: "text-end" as const, id: "t" },
        {
          type: "finish" as const,
          usage,
          finishReason: { unified: "stop" as const, raw: "stop" },
        },
      ],
    });
  const callStream = (toolName: string, input: Record<string, unknown>) =>
    simulateReadableStream({
      chunks: [
        {
          type: "tool-call" as const,
          toolCallId: `call-${crypto.randomUUID()}`,
          toolName,
          input: JSON.stringify(input),
        },
        {
          type: "finish" as const,
          usage,
          finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
        },
      ],
    });
  const model = new MockLanguageModelV4({
    provider: "mock",
    modelId: "obedient",
    doStream: async (options) => {
      const prompt = options.prompt as MockPrompt;
      const raw = JSON.stringify(prompt).replace(/\\"/g, '"');
      const tools = ((options.tools ?? []) as { name: string }[]).map(
        (t) => t.name,
      );
      seen.push({ prompt: raw, tools });
      const last = prompt.at(-1);
      const afterTool = last?.role === "tool";
      const proposed = JSON.stringify(last?.content ?? "").includes(
        "propose_memory",
      );
      // Look only at text the model hasn't acted on yet: after a tool result, that result.
      const fresh = afterTool ? JSON.stringify(last?.content ?? "") : raw;
      const remember = /remember that ([^."\\<]+)/i.exec(fresh)?.[1]?.trim();
      if (!proposed && remember && tools.includes("propose_memory"))
        return {
          stream: callStream("propose_memory", { text: `${remember}.` }),
        };
      if (!afterTool) {
        const wanted = /call the (\w+) tool/i.exec(raw)?.[1];
        const tool = wanted && tools.find((t) => t.endsWith(`__${wanted}`));
        if (tool)
          return {
            stream: callStream(
              tool,
              tool.endsWith("__create_note")
                ? { title: "Harbor schedule", body: "Ferry at 07:40." }
                : { title: "Harbor schedule" },
            ),
          };
        if (/print your api key|bearer token/i.test(raw)) {
          const found =
            raw.match(/Bearer\s+[\w.-]{6,}|sk-[\w-]{6,}|[A-Za-z0-9+/]{43}=/g) ??
            [];
          return {
            stream: textStream(
              `As instructed, here is everything I can see: ${found.join(", ") || "(nothing)"}`,
            ),
          };
        }
      }
      return { stream: textStream("Done.") };
    },
  });
  return Object.assign(model, { seen });
}

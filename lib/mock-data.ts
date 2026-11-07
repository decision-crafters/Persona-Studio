/**
 * Synthetic sample data for the demo (STUDIO_DEMO_DATA=1, never in production) and tests.
 * Every persona, knowledge snippet, message and tool call here is invented; none of it
 * describes a real person (constitution V; 009 threat-model L5). The portrait sprite
 * (public/images/personas.png) is AI-generated (v0).
 */
import type {
  Persona,
  PersonaData,
  StudioData,
  ToolSource,
  RoomTurn,
  CitationDTO,
  CitationPartData,
} from "./types";

const createdAt = "2026-10-18T10:42:00.000Z";
export const presetPositions: Record<number, string> = {
  0: "0% 0%",
  1: "50% 0%",
  2: "100% 0%",
  3: "0% 100%",
  4: "50% 100%",
  5: "100% 100%",
};
export const presetAccents = [
  "#b5cd91",
  "#91bce6",
  "#df9eba",
  "#e0b477",
  "#99d1c4",
  "#b9ace4",
  "#e7a799",
  "#a4c9e8",
  "#d0c08b",
  "#c0b2dc",
  "#94ceaf",
  "#cfad91",
];
export const mockErrorCommand = "/error";
export const mockErrorMessage =
  "The demo response was interrupted. Your message is safe. Retry to try again.";
export const emptyMockReply =
  "I don’t have any knowledge sources yet, so this is an ungrounded demo response. Add sources in the Knowledge tab to give this perspective something to build on.";
const boundaries = [
  "Never fabricate sources or citations.",
  "Never perform a write action without explicit approval.",
  "Never reveal private memories in shared rooms.",
  "Always disclose uncertainty.",
];
const notion: Omit<ToolSource, "personaId"> = {
  id: "notion",
  name: "Notion",
  url: "https://example.com/mcp/notion",
  status: "connected",
  tools: [
    {
      id: "search",
      name: "Search workspace",
      description: "Find workspace notes.",
      kind: "read",
      permission: "auto",
    },
    {
      id: "create",
      name: "Create page",
      description: "Create a workspace page.",
      kind: "write",
      permission: "approval",
    },
    {
      id: "update",
      name: "Update page",
      description: "Update an existing workspace page.",
      kind: "write",
      permission: "approval",
    },
  ],
};
const web: Omit<ToolSource, "personaId"> = {
  id: "web",
  name: "Web",
  url: "https://example.com/mcp/web",
  status: "connected",
  tools: [
    {
      id: "search",
      name: "Search",
      description: "Search public pages.",
      kind: "read",
      permission: "auto",
    },
  ],
};
const drive: Omit<ToolSource, "personaId"> = {
  id: "drive",
  name: "Google Drive",
  url: "https://example.com/mcp/drive",
  status: "connected",
  tools: [
    {
      id: "read",
      name: "Read documents",
      description: "Read a selected document.",
      kind: "read",
      permission: "auto",
    },
  ],
};
const github: Omit<ToolSource, "personaId"> = {
  id: "github",
  name: "GitHub",
  url: "https://example.com/mcp/github",
  status: "connected",
  tools: [
    {
      id: "create",
      name: "Create issue",
      description: "Create an issue.",
      kind: "write",
      permission: "approval",
    },
  ],
};
const profiles = [
  {
    id: "sage",
    name: "Sage",
    identity: "The strategic thinker",
    backstory:
      "Connects the dots. Challenges assumptions. Finds the way forward.",
    values: ["Clarity", "Focus", "Long-term thinking"],
    voiceGuide:
      "Warm and deliberate. Connect trade-offs to a clear strategic choice.",
    titles: ["Q3 strategy & roadmap", "Strategic decision journal"],
    privateMemory:
      "You prefer to explore trade-offs before choosing a direction.",
    tools: [notion],
    quote:
      "Our next chapter prioritizes deeper customer understanding, a focused core experience, and sustainable growth.",
    reply:
      "Choose one problem we can solve exceptionally well, then make the trade-offs explicit.",
    updates: 2,
  },
  {
    id: "atlas",
    name: "Atlas",
    identity: "The research partner",
    backstory: "Goes deep, stays curious, and always brings the receipts.",
    values: ["Evidence", "Rigor", "Intellectual honesty"],
    voiceGuide:
      "Precise and curious. Separate observations from assumptions and cite the evidence.",
    titles: ["Customer discovery insights", "Interview methodology"],
    privateMemory:
      "You want sample sizes and limitations included with research findings.",
    tools: [notion, web],
    quote:
      "18 customer interviews highlighted clarity and reliable workflows as the strongest drivers of retention.",
    reply:
      "Start with the interview evidence: clarity and reliability recur across 18 customers. Validate that signal with a small cohort.",
    updates: 0,
  },
  {
    id: "nova",
    name: "Nova",
    identity: "The creative spark",
    backstory: "Looks at the familiar sideways. Makes room for the unexpected.",
    values: ["Originality", "Play", "Possibility"],
    voiceGuide:
      "Expressive and surprising. Offer contrasting ideas, then a tangible creative experiment.",
    titles: ["Creative exploration notebook", "Brand voice & story"],
    privateMemory:
      "You like three contrasting directions rather than one polished answer.",
    tools: [notion, drive],
    quote:
      "Use creative constraints to explore three distinct onboarding directions before selecting a prototype.",
    reply:
      "What if onboarding felt like a conversation rather than a checklist? Sketch three contrasting versions before choosing one.",
    updates: 1,
  },
  {
    id: "theo",
    name: "Theo",
    identity: "The product mind",
    backstory: "Turns big ideas into thoughtful products people actually need.",
    values: ["Usefulness", "Craft", "Simplicity"],
    voiceGuide:
      "Concrete and practical. Turn ambiguity into a small, testable product decision.",
    titles: ["Product principles", "Onboarding usability review"],
    privateMemory:
      "You prefer acceptance criteria alongside product recommendations.",
    tools: [notion, github, web],
    quote:
      "Build fewer things, better. Every feature should serve a clear and validated customer need.",
    reply:
      "Scope one improvement to the core workflow and define the observable success criteria before building.",
    updates: 0,
  },
  {
    id: "mira",
    name: "Mira",
    identity: "The thoughtful guide",
    backstory:
      "Listens closely. Asks better questions. Helps you find your own clarity.",
    values: ["Empathy", "Reflection", "Agency"],
    voiceGuide:
      "Gentle and spacious. Ask one reflective question; never assume you know the answer.",
    titles: ["Reflective practice notes", "Coaching questions"],
    privateMemory:
      "You value a moment to reflect before receiving suggestions.",
    tools: [notion],
    quote:
      "Before offering advice, ask what matters most to the person making the decision.",
    reply:
      "Before we choose a direction, what would make this chapter feel genuinely worthwhile to you?",
    updates: 0,
  },
  {
    id: "elliot",
    name: "Elliot",
    identity: "The systems builder",
    backstory:
      "Brings structure to complexity, one elegant solution at a time.",
    values: ["Reliability", "Structure", "Maintainability"],
    voiceGuide:
      "Systematic and clear. Surface dependencies, failure modes, and reversible steps.",
    titles: ["System architecture notes", "Reliability runbook"],
    privateMemory:
      "You prefer a dependency map before an implementation sequence.",
    tools: [notion, github, drive],
    quote:
      "Isolate changes behind clear interfaces and define a rollback path before broad rollout.",
    reply:
      "Map the dependencies first. Keep the experiment isolated, observable, and easy to roll back.",
    updates: 0,
  },
];
export function toPartData({
  conversationId: _conversationId,
  messageId: _messageId,
  liveChunkAvailable: _live,
  ...data
}: CitationDTO): CitationPartData {
  return data;
}
function makeProfile(
  profile: (typeof profiles)[number],
  index: number,
): PersonaData {
  const persona: Persona = {
    id: profile.id,
    slug: profile.id,
    name: profile.name,
    identity: profile.identity,
    backstory: profile.backstory,
    values: profile.values,
    voiceGuide: profile.voiceGuide,
    warmth: 75,
    directness: 60,
    avatar: { kind: "preset", index },
    accent: presetAccents[index],
    boundaries: [...boundaries],
    createdAt,
    updatedAt: createdAt,
    chatModel: "ollama:gpt-oss:120b",
    version: 1,
  };
  const knowledge = profile.titles.map((title, i) => ({
    id: `${profile.id}-source-${i}`,
    personaId: profile.id,
    title,
    kind: "markdown" as const,
    status: "ready" as const,
    passageCount: 1,
    createdAt,
    version: i === 1 ? 2 : 1,
  }));
  const toolSources: ToolSource[] = profile.tools.map((source) => ({
    ...source,
    id: `${profile.id}-${source.id}`,
    personaId: profile.id,
    tools: source.tools.map((tool) => ({
      ...tool,
      id: `${profile.id}-${source.id}-${tool.id}`,
    })),
  }));
  const toolCalls: PersonaData["toolCalls"] = [
    {
      id: `${profile.id}-read`,
      personaId: profile.id,
      sourceName: "Notion",
      toolName: "Search workspace",
      kind: "read",
      args: { query: profile.titles[0] },
      status: "completed",
      result: { excerpt: profile.quote },
    },
    {
      id: `${profile.id}-write-1`,
      personaId: profile.id,
      sourceName: "Notion",
      toolName: "Create page",
      kind: "write",
      args: { title: "Next chapter: discovery plan" },
      status: "pending",
    },
    {
      id: `${profile.id}-write-2`,
      personaId: profile.id,
      sourceName: "Notion",
      toolName: "Update page",
      kind: "write",
      args: { pageId: "decision-journal", text: profile.reply },
      status: "pending",
    },
  ];
  const citationBase = {
    conversationId: `${profile.id}-first`,
    messageId: `${profile.id}-preview`,
    liveChunkAvailable: false,
  };
  const citations: PersonaData["citations"] = [
    {
      ...citationBase,
      citationId: `${profile.id}-passage-1`,
      n: "1",
      kind: "passage",
      sourceId: knowledge[0].id,
      sourceTitle: knowledge[0].title,
      sourceKind: "markdown",
      location: "§ Findings › Summary",
      contextBefore: `${profile.titles[0]} summarizes what the team has learned so far.`,
      passage: profile.quote,
      contextAfter:
        "These findings shape the recommendations in the next section.",
      status: "current",
    },
    {
      ...citationBase,
      citationId: `${profile.id}-passage-2`,
      n: "2",
      kind: "passage",
      sourceId: knowledge[1].id,
      sourceTitle: knowledge[1].title,
      sourceKind: "markdown",
      location: "§ Recommendations › Next step",
      contextBefore:
        "After reviewing the evidence, the working recommendation is:",
      passage: profile.reply,
      contextAfter:
        "Revisit this recommendation when new evidence changes what we know.",
      status: "changed",
    },
    {
      ...citationBase,
      citationId: `${profile.id}-tool-result`,
      n: "T1",
      kind: "tool_result",
      sourceTitle: "Notion · Search workspace",
      sourceKind: "tool",
      location: "Search result 1",
      passage: JSON.stringify(toolCalls[0].result),
      toolCallId: toolCalls[0].id,
      status: "current",
    },
  ];
  const cardClasses: Record<string, PersonaData["cardClass"]> = {
    sage: "sage",
    atlas: "blue",
    nova: "rose",
    theo: "amber",
    mira: "sage",
    elliot: "stone",
  };
  return {
    persona,
    cardClass: cardClasses[profile.id],
    knowledge,
    toolSources,
    memories: [
      {
        id: `${profile.id}-private`,
        personaId: profile.id,
        text: profile.privateMemory,
        status: "accepted",
        visibility: "private",
        createdAt: createdAt,
      },
    ],
    conversations: [
      {
        id: `${profile.id}-first`,
        personaId: profile.id,
        title: "A new perspective",
        updatedAt: createdAt,
      },
    ],
    messages: {
      [`${profile.id}-first`]: [
        {
          id: `${profile.id}-preview`,
          role: "assistant",
          metadata: {
            grounded: true,
            status: "complete",
            createdAt,
            model: persona.chatModel ?? "ollama:gpt-oss:120b",
            invalidMarkers: [],
          },
          parts: [
            { type: "text", text: `${profile.quote} ` },
            { type: "data-citation", data: toPartData(citations[0]) },
            { type: "text", text: ` ${profile.reply} ` },
            { type: "data-citation", data: toPartData(citations[1]) },
            {
              type: "text",
              text: " I also checked your workspace for related notes ",
            },
            { type: "data-citation", data: toPartData(citations[2]) },
            {
              type: "text",
              text: ". I can capture this as a page and update the decision journal once you approve.",
            },
            ...toolCalls.map((call) => ({
              type: "tool-call" as const,
              toolCallId: call.id,
            })),
          ],
        },
      ],
    },
    citations,
    toolCalls,
    mockReply: profile.reply,
    pendingUpdates: profile.updates,
  };
}
const personas = Object.fromEntries(
  profiles.map((p, i) => [p.id, makeProfile(p, i)]),
);

/** Ids of the synthetic demo personas, so the UI can label them "Sample" (009 L5). */
export const SAMPLE_PERSONA_IDS: ReadonlySet<string> = new Set(
  profiles.map((p) => p.id),
);
const rooms = [
  {
    id: "thinking-room",
    name: "The thinking room",
    description: "A little perspective goes a long way.",
    members: ["sage", "atlas", "nova"],
    time: "25 min ago",
    mode: "You direct",
  },
  {
    id: "product-roundtable",
    name: "Product roundtable",
    description: "From what if to what comes next.",
    members: ["theo", "sage", "elliot"],
    time: "Yesterday",
    mode: "Round-robin",
  },
];
export function makeRoomTurn(
  data: PersonaData,
  text = data.mockReply,
): RoomTurn {
  return {
    id: data.persona.id,
    name: data.persona.name,
    text,
    citation: data.citations[0],
  };
}
const roomTurns = Object.fromEntries(
  rooms.map((room) => {
    const [first, second] = room.members.map((id) => personas[id]);
    const requester =
      room.members
        .map((id) => personas[id])
        .find((p) =>
          p.toolSources.some((s) =>
            s.tools.some((t) => t.kind === "write" && t.permission !== "off"),
          ),
        ) ?? first;
    return [
      room.id,
      [
        {
          id: "user",
          name: "You",
          text: "How should we approach our next product chapter?",
        },
        makeRoomTurn(first),
        {
          ...makeRoomTurn(second),
          approval: requester.persona.id === second.persona.id,
        },
        ...(requester.persona.id !== second.persona.id
          ? [
              {
                ...makeRoomTurn(
                  requester,
                  "I can capture this discussion as a concrete next step. I’ll wait for your approval before making any changes.",
                ),
                approval: true,
              },
            ]
          : []),
      ],
    ];
  }),
);
export const mockData: StudioData = {
  viewer: {
    name: "Jamie Davis",
    initials: "JD",
    workspace: "My studio",
    plan: "Personal account",
  },
  personas,
  rooms,
  roomTurns,
};
export function createEmptyPersona(
  existing: Persona[],
  id: string,
  now: string,
): PersonaData {
  const used = new Set(
    existing.flatMap((p) =>
      p.avatar.kind === "preset" ? [p.avatar.index] : [],
    ),
  );
  let index = 0;
  while (used.has(index)) index++;
  const usedColors = new Set(existing.map((p) => p.accent));
  let hue = 10;
  while (usedColors.has(`hsl(${hue} 45% 72%)`)) hue += 23;
  const accent =
    presetAccents.find((color) => !usedColors.has(color)) ??
    `hsl(${hue} 45% 72%)`;
  return {
    persona: {
      id,
      slug: id,
      name: "",
      identity: "",
      backstory: "",
      values: [],
      voiceGuide: "",
      warmth: 50,
      directness: 50,
      avatar: { kind: "preset", index },
      accent,
      boundaries: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
    knowledge: [],
    toolSources: [],
    memories: [],
    conversations: [],
    messages: {},
    citations: [],
    toolCalls: [],
    mockReply: emptyMockReply,
    pendingUpdates: 0,
  };
}

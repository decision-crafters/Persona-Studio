import { TOKEN_VALUES } from "@/lib/design/token-values";

/** Synthetic mockup data only. No owner records, no live YouTube fetch. */

export const MOCK_PERSONA = {
  name: "Nia Calder",
  role: "River ecologist",
  identity: "River ecologist",
  colour: "sage",
  accent: TOKEN_VALUES["--identity-sage"],
  avatar: { kind: "preset" as const, index: 1 },
  soul: "A patient field scientist who explains river systems through what the water is doing, not through slogans.",
  guide:
    "Answer from the talk transcript. Cite the passage. If the transcript does not cover the question, say so.",
  purpose:
    "Help a student test claims about flood memory against what Nia actually said.",
};

export const MOCK_TALK = {
  url: "https://www.youtube.com/watch?v=nia-calder-rivers",
  title: "How rivers remember a flood",
  speaker: "Nia Calder",
  warning:
    "This mockup treats the link as a single-speaker talk. A panel would mix voices, and the draft would say so.",
};

export const MOCK_TRANSCRIPT = [
  {
    t: "00:42",
    text: "A river does not forget a flood in one season. The gravel bar keeps the high-water mark long after the banks look calm.",
  },
  {
    t: "04:18",
    text: "If you only sample the quiet reach, you will write a gentle story. The memory is in the places that still look disturbed.",
  },
  {
    t: "11:05",
    text: "I will not claim the river intends anything. I am describing a record the water leaves in the channel.",
  },
];

export const MOCK_CHAT = [
  {
    id: "m1",
    from: "owner" as const,
    text: "Does a quiet summer mean the river has recovered from last year's flood?",
  },
  {
    id: "m2",
    from: "persona" as const,
    text: "Not from the banks alone. The gravel bar can keep the high-water mark after the reach looks calm.",
    cite: "00:42",
    passage: MOCK_TRANSCRIPT[0].text,
  },
  {
    id: "m3",
    from: "owner" as const,
    text: "Did you say the river intends to remember?",
  },
  {
    id: "m4",
    from: "persona" as const,
    text: "No. The talk refuses that claim. It describes a record the water leaves in the channel.",
    cite: "11:05",
    passage: MOCK_TRANSCRIPT[2].text,
  },
];

export const MOCK_RUNS = {
  needsYou: [
    {
      id: "r1",
      title: "Evening reading",
      persona: "Nia Calder",
      summary:
        "The run paused on a tool card. Approve or decline the source lookup before it continues.",
      action: "Open conversation",
    },
  ],
  problems: [
    {
      id: "r2",
      title: "Morning digest",
      persona: "Nia Calder",
      summary:
        "The schedule paused after two failed starts. Check the model connection, then resume.",
      action: "Open conversation",
    },
  ],
  history: [
    {
      id: "r3",
      title: "Seminar notes",
      persona: "Nia Calder",
      summary:
        "Finished. The notes cite the flood-memory passage and mark one ungrounded aside.",
      action: "Open conversation",
    },
  ],
};

export const MOCK_NAV = [
  { href: "/mockup/chat", label: "Chat" },
  { href: "/mockup/create", label: "Quick-create" },
  { href: "/mockup/edit", label: "Editor" },
  { href: "/mockup/runs", label: "Runs" },
  { href: "/mockup", label: "Landing" },
];

import { personaContext } from './persona-context';

export type Persona = {
  id: number;
  name: string;
  role: string;
  summary: string;
  sources: number;
  tools: string[];
  evolved: string;
  color: string;
  tag?: string;
  values?: string;
  guide?: string;
  warmth?: number;
  directness?: number;
  avatar?: number;
  knowledge?: string[];
  permissions?: Record<string, string>;
  boundaries?: string[];
  extraBoundary?: string;
  privateMemory?: string;
  sharedMemory?: string;
  boundaryRules?: string[];
};
export const initialPersonas: Persona[] = [
  {
    id: 0,
    name: "Sage",
    role: "The strategic thinker",
    summary:
      "Connects the dots. Challenges assumptions. Finds the way forward.",
    sources: 24,
    tools: ["notion", "search", "drive"],
    evolved: "2 hours ago",
    color: "sage",
    tag: "2 updates",
  },
  {
    id: 1,
    name: "Atlas",
    role: "The research partner",
    summary: "Goes deep, stays curious, and always brings the receipts.",
    sources: 38,
    tools: ["search", "notion"],
    evolved: "Yesterday",
    color: "blue",
  },
  {
    id: 2,
    name: "Nova",
    role: "The creative spark",
    summary: "Looks at the familiar sideways. Makes room for the unexpected.",
    sources: 16,
    tools: ["notion", "drive"],
    evolved: "3 days ago",
    color: "rose",
    tag: "1 update",
  },
  {
    id: 3,
    name: "Theo",
    role: "The product mind",
    summary: "Turns big ideas into thoughtful products people actually need.",
    sources: 31,
    tools: ["notion", "code", "search"],
    evolved: "Yesterday",
    color: "amber",
  },
  {
    id: 4,
    name: "Mira",
    role: "The thoughtful guide",
    summary:
      "Listens closely. Asks better questions. Helps you find your own clarity.",
    sources: 12,
    tools: ["notion"],
    evolved: "4 days ago",
    color: "sage",
  },
  {
    id: 5,
    name: "Elliot",
    role: "The systems builder",
    summary: "Brings structure to complexity, one elegant solution at a time.",
    sources: 27,
    tools: ["code", "notion", "drive"],
    evolved: "2 days ago",
    color: "stone",
  },
];
export const initialRooms = [
  {
    name: "The thinking room",
    description: "A little perspective goes a long way.",
    members: [0, 1, 2],
    time: "25 min ago",
    mode: "You direct",
  },
  {
    name: "Product roundtable",
    description: "From what if to what comes next.",
    members: [3, 0, 5],
    time: "Yesterday",
    mode: "Round-robin",
  },
];
export function Portrait({ id, size = 48 }: { id: number; size?: number }) {
  return (
    <span
      role="img"
      aria-label={`${initialPersonas[id % 6]?.name ?? "Persona"} portrait`}
      className="portrait"
      style={{
        width: size,
        height: size,
        outline: `2px solid var(--persona-accent, ${personaContext(initialPersonas[id % 6]).accent})`,
        outlineOffset: 2,
        backgroundPosition: `${(id % 3) * 50}% ${Math.floor((id % 6) / 3) * 100}%`,
      }}
    />
  );
}

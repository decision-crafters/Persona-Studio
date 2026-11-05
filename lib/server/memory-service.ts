import "server-only";
import { z } from "zod";
import type { Db } from "./db/client";
import { fail, ok, type ActionResult } from "./actions/result";
import { getPersona } from "./repos/personas";
import {
  applyMemoryAction,
  listMemoryWithOrigin,
  type MemoryRow,
} from "./repos/memory";
import {
  decideInputSchema,
  deleteInputSchema,
  editInputSchema,
  type MemoryAction,
} from "@/lib/memory-states";
import type { MemoryItem } from "@/lib/types";

/**
 * Memory actions (T093; contracts/server-actions.md › Memory). Server Actions in
 * `actions/memory.ts` resolve the owner and call these. Each decides one memory only
 * (no bulk accept, C-02) and is owner-scoped: another owner's memory is `not_found`.
 */
const ORIGIN_CHARS = 160;

function originSnippet(parts: unknown): string | undefined {
  if (!Array.isArray(parts)) return undefined;
  const text = parts
    .map((p) =>
      p && typeof p === "object" && (p as { type?: string }).type === "text"
        ? String((p as { text?: unknown }).text ?? "")
        : "",
    )
    .join("")
    .trim();
  if (!text) return undefined;
  return text.length > ORIGIN_CHARS ? `${text.slice(0, ORIGIN_CHARS)}…` : text;
}

export function toMemoryItem(
  m: MemoryRow,
  origin: { parts?: unknown; conversationId?: string | null } = {},
): MemoryItem {
  return {
    id: m.id,
    personaId: m.personaId,
    text: m.status === "proposed" ? m.proposedText : (m.text ?? ""),
    status: m.status === "deleted" ? "rejected" : m.status,
    visibility: "private",
    originMessageId: m.originMessageId ?? undefined,
    originText: originSnippet(origin.parts),
    originConversationId: origin.conversationId ?? undefined,
    createdAt: m.createdAt.toISOString(),
    decidedAt: m.decidedAt?.toISOString(),
  };
}

export async function listMemory(
  db: Db,
  ownerId: string,
  input: { personaId: string },
): Promise<ActionResult<{ proposed: MemoryItem[]; accepted: MemoryItem[] }>> {
  const parsed = z.object({ personaId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Invalid persona");
  if (!(await getPersona(db, ownerId, parsed.data.personaId)))
    return fail("not_found", "Persona not found");
  const rows = await listMemoryWithOrigin(db, ownerId, parsed.data.personaId);
  const items = rows.map((r) =>
    toMemoryItem(r.memory, {
      parts: r.originText,
      conversationId: r.originConversationId,
    }),
  );
  return ok({
    proposed: items.filter((m) => m.status === "proposed"),
    accepted: items.filter((m) => m.status === "accepted"),
  });
}

async function apply<T>(
  db: Db,
  ownerId: string,
  memoryId: string,
  action: MemoryAction,
  shape: (row: MemoryRow) => T,
): Promise<ActionResult<T>> {
  const r = await applyMemoryAction(db, ownerId, memoryId, action);
  if (r.ok) return ok(shape(r.row));
  if (r.code === "not_found") return fail("not_found", "Memory not found");
  return fail(r.code, r.message);
}

export async function decideMemoryProposal(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string; status: "accepted" | "rejected" }>> {
  const parsed = decideInputSchema.safeParse(input);
  if (!parsed.success)
    return fail(
      "invalid_input",
      "Decide one memory: accept (optionally edited) or reject",
      parsed.error.issues,
    );
  const d = parsed.data;
  return apply(
    db,
    ownerId,
    d.memoryId,
    d.decision === "accept"
      ? { type: "accept", text: d.text }
      : { type: "reject" },
    (row) => ({ id: row.id, status: row.status as "accepted" | "rejected" }),
  );
}

export async function editMemory(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = editInputSchema.safeParse(input);
  if (!parsed.success)
    return fail("invalid_input", "A memory needs 1 to 500 characters");
  return apply(
    db,
    ownerId,
    parsed.data.memoryId,
    { type: "edit", text: parsed.data.text },
    (row) => ({ id: row.id }),
  );
}

export async function deleteMemory(
  db: Db,
  ownerId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteInputSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Invalid memory");
  return apply(
    db,
    ownerId,
    parsed.data.memoryId,
    { type: "delete" },
    (row) => ({ id: row.id }),
  );
}

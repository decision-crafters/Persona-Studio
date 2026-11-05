import { StudioChatRoute } from "@/components/studio-chat-route";
import { getDb } from "@/lib/server/db/client";
import { getOwner } from "@/lib/server/require-owner";
import {
  getConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { citationStatuses } from "@/lib/server/repos/citations";
import { memoryStatuses } from "@/lib/server/repos/memory";
import type { PersonaUIMessage } from "@/lib/chat/types";

/** Loads a saved conversation from Postgres so its URL reopens it exactly (US1/US2). */
async function loadMessages(personaId: string, conversationId: string) {
  const owner = await getOwner();
  if (!owner) return undefined;
  const db = await getDb();
  const conversation = await getConversation(db, owner.ownerId, conversationId);
  if (!conversation || conversation.personaId !== personaId) return undefined;
  const rows = await listMessages(db, owner.ownerId, conversationId);
  const statuses = await citationStatuses(
    db,
    owner.ownerId,
    rows.map((r) => r.id),
  );
  // Proposal cards show the decision made since the reply (deleted reads as accepted).
  const memoryIds = rows.flatMap((r) =>
    (r.parts as PersonaUIMessage["parts"]).flatMap((p) =>
      p.type === "data-memory-proposal" ? [p.data.memoryId] : [],
    ),
  );
  const memory = await memoryStatuses(db, owner.ownerId, memoryIds);
  return rows.map((r): PersonaUIMessage => ({
    id: r.id,
    role: r.role,
    metadata: r.metadata ?? {
      grounded: false,
      invalidMarkers: [],
      model: "",
      status: "complete",
      createdAt: r.createdAt.toISOString(),
    },
    parts: (r.parts as PersonaUIMessage["parts"]).map((p) =>
      p.type === "data-citation"
        ? {
            ...p,
            data: {
              ...p.data,
              status: statuses.get(p.data.citationId) ?? p.data.status,
            },
          }
        : p.type === "data-memory-proposal"
          ? {
              ...p,
              data: {
                ...p.data,
                status: ((s) =>
                  s === "deleted" ? "accepted" : (s ?? p.data.status))(
                  memory.get(p.data.memoryId),
                ),
              },
            }
          : p,
    ),
  }));
}

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ personaId: string; conversationId: string }>;
}) {
  const { personaId, conversationId } = await params;
  const initialMessages = await loadMessages(personaId, conversationId);
  return (
    <StudioChatRoute
      personaId={personaId}
      conversationId={conversationId}
      initialMessages={initialMessages}
    />
  );
}

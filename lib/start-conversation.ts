"use client";
import {
  createConversation as createConversationAction,
  deleteConversation as deleteConversationAction,
  renameConversation as renameConversationAction,
} from "@/lib/server/actions/conversations";
import type { Conversation, PersonaData } from "./types";

/** Creates a conversation on the server for live personas, or in the session store for demo ones. */
export async function startConversation(
  entry: PersonaData,
  store: {
    createConversation: (personaId: string) => Conversation;
    addConversation: (c: Conversation) => void;
  },
): Promise<Conversation> {
  if (!entry.live) return store.createConversation(entry.persona.id);
  const result = await createConversationAction({
    personaId: entry.persona.id,
  });
  if (!result.ok) throw new Error(result.error.message);
  const conversation: Conversation = {
    id: result.data.id,
    personaId: entry.persona.id,
    title: result.data.title,
    updatedAt: result.data.updatedAt,
  };
  store.addConversation(conversation);
  return conversation;
}

/** Renames on the server for live personas, then in the session store. */
export async function renameConversationIn(
  entry: PersonaData,
  store: {
    renameConversation: (personaId: string, id: string, title: string) => void;
  },
  id: string,
  title: string,
): Promise<void> {
  const trimmed = title.trim();
  if (!trimmed || trimmed.length > 80)
    throw new Error("Title must be 1–80 characters");
  if (entry.live) {
    const result = await renameConversationAction({ id, title: trimmed });
    if (!result.ok) throw new Error(result.error.message);
  }
  store.renameConversation(entry.persona.id, id, trimmed);
}

/** Deletes on the server for live personas, then from the session store. */
export async function deleteConversationIn(
  entry: PersonaData,
  store: { removeConversation: (personaId: string, id: string) => void },
  id: string,
): Promise<void> {
  if (entry.live) {
    const result = await deleteConversationAction({ id });
    if (!result.ok) throw new Error(result.error.message);
  }
  store.removeConversation(entry.persona.id, id);
}

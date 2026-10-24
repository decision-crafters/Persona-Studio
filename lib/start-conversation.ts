"use client";
import { createConversation as createConversationAction } from "@/lib/server/actions/conversations";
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

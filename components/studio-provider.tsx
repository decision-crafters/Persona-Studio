"use client";
import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import type {
  Conversation,
  Message,
  PersonaData,
  StudioData,
  ToolCall,
} from "@/lib/types";

type StudioStore = {
  data: StudioData;
  savePersona: (data: PersonaData) => void;
  createConversation: (personaId: string) => Conversation;
  updateMessages: (
    personaId: string,
    conversationId: string,
    update: (messages: Message[]) => Message[],
  ) => void;
  updateToolCalls: (
    personaId: string,
    update: (calls: ToolCall[]) => ToolCall[],
  ) => void;
};
const StudioContext = createContext<StudioStore | null>(null);
export function StudioProvider({
  initialData,
  children,
}: {
  initialData: StudioData;
  children: ReactNode;
}) {
  const [data, setData] = useState(initialData);
  const savePersona = useCallback(
    (entry: PersonaData) =>
      setData((prev) => ({
        ...prev,
        personas: { ...prev.personas, [entry.persona.id]: entry },
      })),
    [],
  );
  const createConversation = useCallback((personaId: string) => {
    const conversation: Conversation = {
      id: crypto.randomUUID(),
      personaId,
      title: "New conversation",
      updatedAt: new Date().toISOString(),
    };
    setData((prev) => {
      const entry = prev.personas[personaId];
      if (!entry) return prev;
      return {
        ...prev,
        personas: {
          ...prev.personas,
          [personaId]: {
            ...entry,
            conversations: [conversation, ...entry.conversations],
            messages: { ...entry.messages, [conversation.id]: [] },
          },
        },
      };
    });
    return conversation;
  }, []);
  const updateMessages = useCallback(
    (
      personaId: string,
      conversationId: string,
      update: (messages: Message[]) => Message[],
    ) => {
      setData((prev) => {
        const entry = prev.personas[personaId];
        if (!entry || !entry.conversations.some((c) => c.id === conversationId))
          return prev;
        const messages = update(entry.messages[conversationId] ?? []);
        const firstText = messages
          .find((m) => m.role === "user")
          ?.parts.find((p) => p.type === "text");
        return {
          ...prev,
          personas: {
            ...prev.personas,
            [personaId]: {
              ...entry,
              messages: { ...entry.messages, [conversationId]: messages },
              conversations: entry.conversations.map((c) =>
                c.id === conversationId
                  ? {
                      ...c,
                      title:
                        firstText?.type === "text"
                          ? firstText.text.slice(0, 48)
                          : c.title,
                      updatedAt:
                        messages.at(-1)?.metadata.createdAt ?? c.updatedAt,
                    }
                  : c,
              ),
            },
          },
        };
      });
    },
    [],
  );
  const updateToolCalls = useCallback(
    (personaId: string, update: (calls: ToolCall[]) => ToolCall[]) =>
      setData((prev) => {
        const entry = prev.personas[personaId];
        if (!entry) return prev;
        return {
          ...prev,
          personas: {
            ...prev.personas,
            [personaId]: { ...entry, toolCalls: update(entry.toolCalls) },
          },
        };
      }),
    [],
  );
  return (
    <StudioContext.Provider
      value={{
        data,
        savePersona,
        createConversation,
        updateMessages,
        updateToolCalls,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}
export function useStudio() {
  const store = useContext(StudioContext);
  if (!store) throw new Error("StudioProvider is required");
  return store;
}

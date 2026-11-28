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
  /** Adds a conversation that already exists on the server. */
  addConversation: (conversation: Conversation) => void;
  renameConversation: (
    personaId: string,
    conversationId: string,
    title: string,
  ) => void;
  removeConversation: (personaId: string, conversationId: string) => void;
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
  // A server refresh (router.refresh) brings new initialData: adopt it.
  const [prevInitial, setPrevInitial] = useState(initialData);
  if (initialData !== prevInitial) {
    setPrevInitial(initialData);
    setData(initialData);
  }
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
  const addConversation = useCallback((conversation: Conversation) => {
    setData((prev) => {
      const entry = prev.personas[conversation.personaId];
      if (!entry || entry.conversations.some((c) => c.id === conversation.id))
        return prev;
      return {
        ...prev,
        personas: {
          ...prev.personas,
          [conversation.personaId]: {
            ...entry,
            conversations: [conversation, ...entry.conversations],
          },
        },
      };
    });
  }, []);
  const renameConversation = useCallback(
    (personaId: string, conversationId: string, title: string) =>
      setData((prev) => {
        const entry = prev.personas[personaId];
        if (!entry) return prev;
        return {
          ...prev,
          personas: {
            ...prev.personas,
            [personaId]: {
              ...entry,
              conversations: entry.conversations.map((c) =>
                c.id === conversationId ? { ...c, title } : c,
              ),
            },
          },
        };
      }),
    [],
  );
  const removeConversation = useCallback(
    (personaId: string, conversationId: string) =>
      setData((prev) => {
        const entry = prev.personas[personaId];
        if (!entry) return prev;
        const { [conversationId]: _removed, ...messages } = entry.messages;
        return {
          ...prev,
          personas: {
            ...prev.personas,
            [personaId]: {
              ...entry,
              conversations: entry.conversations.filter(
                (c) => c.id !== conversationId,
              ),
              messages,
            },
          },
        };
      }),
    [],
  );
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
        addConversation,
        renameConversation,
        removeConversation,
        updateMessages,
        updateToolCalls,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}
/** The studio store when inside the provider, else null (static renders, tests). */
export function useOptionalStudio() {
  return useContext(StudioContext);
}

export function useStudio() {
  const store = useContext(StudioContext);
  if (!store) throw new Error("StudioProvider is required");
  return store;
}

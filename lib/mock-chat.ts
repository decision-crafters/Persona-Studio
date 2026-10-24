"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  createElement,
} from "react";
import {
  emptyMockReply,
  mockErrorCommand,
  mockErrorMessage,
} from "./mock-data";
import type { ChatController, Message, PersonaData } from "./types";
type ChatSession = {
  data: PersonaData;
  updateMessages: (
    conversationId: string,
    update: (messages: Message[]) => Message[],
  ) => void;
};
const MockChatContext = createContext<ChatSession | null>(null);
export function MockChatProvider({
  children,
  ...session
}: ChatSession & { children: ReactNode }) {
  return createElement(MockChatContext.Provider, { value: session }, children);
}
export function useMockChat(conversationId: string): ChatController {
  const session = useContext(MockChatContext);
  if (!session) throw new Error("MockChatProvider is required");
  const { data, updateMessages } = session;
  const messages = data.messages[conversationId] ?? [];
  const [streaming, setStreaming] = useState(false);
  const pending = useRef<{
    id: string;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  });
  useEffect(
    () => () => {
      const task = pending.current;
      if (task) {
        clearTimeout(task.timer);
        pending.current = null;
        sessionRef.current.updateMessages(conversationId, (current) =>
          current.map((m) =>
            m.id === task.id
              ? { ...m, metadata: { ...m.metadata, status: "stopped" } }
              : m,
          ),
        );
      }
    },
    [conversationId],
  );
  const status = streaming
    ? "streaming"
    : messages.at(-1)?.metadata.status === "failed"
      ? "error"
      : "idle";
  function run(text: string, retryId?: string) {
    if (pending.current || !text.trim()) return;
    const id = retryId ?? crypto.randomUUID();
    const metadata: Message["metadata"] = {
      createdAt: new Date().toISOString(),
      status: "complete",
      grounded: false,
      model: data.persona.chatModel ?? "ollama:gpt-oss:120b",
      invalidMarkers: [],
    };
    const assistant: Message = { id, role: "assistant", metadata, parts: [] };
    setStreaming(true);
    updateMessages(conversationId, (current) =>
      retryId
        ? current.map((m) => (m.id === retryId ? assistant : m))
        : [
            ...current,
            {
              id: crypto.randomUUID(),
              role: "user",
              metadata: { ...metadata },
              parts: [{ type: "text", text: text.trim() }],
            },
            assistant,
          ],
    );
    const timer = setTimeout(() => {
      if (pending.current?.id !== id) return;
      pending.current = null;
      setStreaming(false);
      const failed = !retryId && text.trim() === mockErrorCommand;
      const citations = data.citations.filter((c) =>
        c.kind === "tool_result"
          ? data.toolCalls.some(
              (t) => t.id === c.toolCallId && t.status === "completed",
            )
          : data.knowledge.some(
              (s) => s.id === c.sourceId && s.status === "ready",
            ),
      );
      updateMessages(conversationId, (current) =>
        current.map((m) =>
          m.id === id
            ? {
                ...m,
                metadata: {
                  ...m.metadata,
                  status: failed ? "failed" : "complete",
                  grounded: !failed && citations.length > 0,
                },
                parts: failed
                  ? []
                  : [
                      {
                        type: "text",
                        text: citations.length
                          ? data.mockReply
                          : emptyMockReply,
                      },
                      ...citations.map(
                        ({
                          conversationId: _conversationId,
                          messageId: _messageId,
                          liveChunkAvailable: _live,
                          ...citation
                        }) => ({
                          type: "data-citation" as const,
                          data: citation,
                        }),
                      ),
                    ],
              }
            : m,
        ),
      );
    }, 1200);
    pending.current = { id, timer };
  }
  return {
    messages,
    status,
    error: status === "error" ? mockErrorMessage : null,
    onSend: (text) => {
      if (status !== "streaming") run(text);
    },
    onStop: () => {
      const task = pending.current;
      if (!task) return;
      clearTimeout(task.timer);
      pending.current = null;
      setStreaming(false);
      updateMessages(conversationId, (current) =>
        current.map((m) =>
          m.id === task.id
            ? { ...m, metadata: { ...m.metadata, status: "stopped" } }
            : m,
        ),
      );
    },
    onRetry: () => {
      const failed = messages.at(-1);
      const user = messages.findLast((m) => m.role === "user");
      const text =
        user?.parts
          .filter((p) => p.type === "text")
          .map((p) => p.text)
          .join("") ?? "";
      if (failed?.metadata.status === "failed") run(text, failed.id);
    },
  };
}

"use client";
import { createContext, useContext, useEffect, useRef, type ReactNode, createElement } from 'react';
import { emptyMockReply, mockErrorCommand, mockErrorMessage } from './mock-data';
import type { ChatController, Message, PersonaData } from './types';

type ChatSession = { data: PersonaData; updateMessages: (conversationId: string, update: (messages: Message[]) => Message[]) => void };
const MockChatContext = createContext<ChatSession | null>(null);
export function MockChatProvider({ children, ...session }: ChatSession & { children: ReactNode }) { return createElement(MockChatContext.Provider, { value: session }, children); }
export function useMockChat(conversationId: string): ChatController {
  const session = useContext(MockChatContext); if (!session) throw new Error('MockChatProvider is required');
  const { data, updateMessages } = session;
  const messages = data.messages[conversationId] ?? [];
  const pending = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const sessionRef = useRef(session); sessionRef.current = session;
  useEffect(() => () => {
    const task = pending.current;
    if (task) { clearTimeout(task.timer); pending.current = null; sessionRef.current.updateMessages(conversationId, current => current.map(m => m.id === task.id && m.status === 'streaming' ? { ...m, status: 'stopped' } : m)); }
  }, [conversationId]);
  const last = messages.at(-1);
  const status = last?.status === 'streaming' ? 'streaming' : last?.status === 'failed' ? 'error' : 'idle';
  function run(text: string, retryId?: string) {
    if (pending.current || !text.trim()) return;
    const id = retryId ?? crypto.randomUUID(); const createdAt = new Date().toISOString();
    const assistant: Message = { id, role: 'assistant', createdAt, status: 'streaming', grounded: false, parts: [] };
    updateMessages(conversationId, current => retryId ? current.map(m => m.id === retryId ? assistant : m) : [...current, { id: crypto.randomUUID(), role: 'user', createdAt, status: 'complete', grounded: false, parts: [{ type: 'text', text: text.trim() }] }, assistant]);
    const timer = setTimeout(() => {
      if (pending.current?.id !== id) return;
      pending.current = null;
      const failed = !retryId && text.trim() === mockErrorCommand;
      const citation = data.citations.find(c => data.knowledge.some(s => s.id === c.sourceId && s.status === 'ready') && data.documents.some(d => d.id === c.sourceId));
      updateMessages(conversationId, current => current.map(m => m.id === id ? { ...m, status: failed ? 'failed' : 'complete', grounded: !failed && !!citation, parts: failed ? [] : [{ type: 'text', text: citation ? data.mockReply : emptyMockReply }, ...(citation ? [{ type: 'citation' as const, citationId: citation.id, n: 1 }] : [])] } : m));
    }, 1200);
    pending.current = { id, timer };
  }
  return { messages, status, error: status === 'error' ? mockErrorMessage : null, onSend: text => { if (status !== 'streaming') run(text); }, onStop: () => { const task = pending.current; if (!task) return; clearTimeout(task.timer); pending.current = null; updateMessages(conversationId, current => current.map(m => m.id === task.id ? { ...m, status: 'stopped' } : m)); }, onRetry: () => { const failed = messages.at(-1); const user = messages.findLast(m => m.role === 'user'); const text = user?.parts.filter(p => p.type === 'text').map(p => p.text).join('') ?? ''; if (failed?.status === 'failed') run(text, failed.id); } };
}

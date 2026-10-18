"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMockChat } from '@/lib/mock-chat';
import type { Citation, PersonaData, SourceDocument } from '@/lib/types';
import { ChatPage } from './chat/chat-page';
import { ChatHeader } from './chat/chat-header';
import { ConversationList } from './chat/conversation-list';
import { Transcript } from './chat/transcript';
import { Composer } from './chat/composer';
import { PersonaContextPanel } from './persona-context-panel';
export function StudioChat({ data, conversationId, onNew }: { data: PersonaData; conversationId: string; onNew: () => void }) {
  const router = useRouter(); const chat = useMockChat(conversationId);
  const [panel, setPanel] = useState<'context' | 'history' | null>(null); const [source, setSource] = useState<SourceDocument | null>(null); const [citation, setCitation] = useState<Citation | undefined>();
  function openContext() { setSource(null); setCitation(undefined); setPanel('context'); }
  return <ChatPage persona={data.persona} header={<ChatHeader persona={data.persona} historyOpen={panel === 'history'} contextOpen={panel === 'context'} onHistory={() => setPanel(panel === 'history' ? null : 'history')} onContext={() => { if (panel === 'context') setPanel(null); else openContext(); }}/>} transcript={<Transcript data={data} chat={chat} onContext={openContext} onCitation={next => { setCitation(next); setSource(data.documents.find(d => d.id === next.sourceId) ?? null); setPanel('context'); }}/>} composer={<Composer name={data.persona.name} status={chat.status} onSend={chat.onSend} onStop={chat.onStop}/>} panel={panel === 'history' ? <ConversationList conversations={data.conversations} activeId={conversationId} onNew={onNew} onClose={() => setPanel(null)}/> : panel === 'context' ? <PersonaContextPanel data={data} source={source} citation={citation} onClose={() => setPanel(null)} onSource={next => { setSource(next); setCitation(undefined); }} onBack={() => { setSource(null); setCitation(undefined); }} onEdit={() => router.push(`/personas/${data.persona.id}/edit?tab=soul`)}/> : null}/>;
}

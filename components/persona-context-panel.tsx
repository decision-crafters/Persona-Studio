"use client";
import { FileText, Lock, X } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Persona, Portrait } from '@/lib/personas';
import { personaContext, personaSources, personaStyle, SourceDocument } from '@/lib/persona-context';

export function PersonaContextPanel({ persona, source, shared, members, onClose, onSource, onBack, onEdit }: { persona: Persona; source: SourceDocument | null; shared: boolean; members: Persona[]; onClose: () => void; onSource: (s: SourceDocument) => void; onBack: () => void; onEdit: () => void }) {
  const profile = personaContext(persona);
  return <aside className="context-panel persona-context" style={personaStyle(persona)} aria-label={source ? 'Source document' : 'Persona context'}>
    <header><h2>{source ? 'Source document' : shared ? 'Shared room memory' : `${persona.name} · Context`}</h2><button aria-label="Close context" onClick={onClose}><X size={17}/></button></header>
    {source ? <article className="context-body source-document" key={source.id}>
      <Button variant="ghost" size="sm" onClick={onBack}>Back to persona context</Button>
      <Badge variant="secondary">Demo source · {source.type}</Badge><h3>{source.title}</h3><small>From {persona.name}&apos;s knowledge · Full demo document</small>
      {source.paragraphs.map((paragraph, i) => <p key={i}>{paragraph === source.quote ? <mark tabIndex={0} ref={el=>{el?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest'});}}>{paragraph}</mark> : paragraph}</p>)}
      <small>The highlighted passage supports the selected citation. Demo sources are not connected to an external workspace.</small>
    </article> : shared ? <div className="context-body"><Badge variant="secondary">Shared with this room</Badge><h3>What we know together</h3>{members.map(p=><section key={p.id} style={personaStyle(p)}><h4 className="persona-name">{p.name}</h4><p>{personaContext(p).sharedMemory || 'No shared memories yet.'}</p></section>)}<small>Private memories are never included here.</small></div> : <Tabs defaultValue="soul" key={persona.id}>
      <TabsList variant="line"><TabsTrigger value="soul">Soul</TabsTrigger><TabsTrigger value="knowledge">Knowledge</TabsTrigger><TabsTrigger value="memory">Memory</TabsTrigger><TabsTrigger value="tools">Tools</TabsTrigger></TabsList>
      <TabsContent value="soul" className="context-body"><Portrait id={persona.avatar??persona.id} size={64}/><h3 className="persona-name">{persona.name}</h3><p>{persona.summary}</p><h4>GUIDING VALUES</h4><div className="flex flex-wrap gap-2">{profile.values.split(',').map(v=><Badge key={v} variant="secondary">{v.trim()}</Badge>)}</div><h4>VOICE</h4><p>{profile.guide}</p><h4>BOUNDARIES</h4>{profile.boundaries.map((b,i)=><p key={i}>{b}</p>)}{persona.extraBoundary&&<p>{persona.extraBoundary}</p>}<Button variant="outline" onClick={onEdit}>Edit persona</Button></TabsContent>
      <TabsContent value="knowledge" className="context-body">{personaSources(persona).map(s=><button className="source-row" key={s.id} onClick={()=>onSource(s)}><FileText size={18}/><span><b>{s.title}</b><small>{s.type} · Read source</small></span></button>)}{!profile.knowledge.length&&<p>No knowledge sources yet.</p>}</TabsContent>
      <TabsContent value="memory" className="context-body"><h4><Lock size={13}/> PRIVATE MEMORY</h4><p>{profile.privateMemory || 'No private memories yet.'}</p><small>Only you and {persona.name}. Not shared in rooms.</small><h4>SHARED MEMORY</h4><p>{profile.sharedMemory || 'No shared memories yet.'}</p><Badge variant="secondary">Visible to room participants</Badge></TabsContent>
      <TabsContent value="tools" className="context-body">{Object.entries(profile.permissions).map(([tool,permission])=><div className="tool-setting" key={tool}><span>{tool}<small>{permission}</small></span><Badge variant="outline">{permission==='Disabled'?'Off':'On'}</Badge></div>)}<Button variant="outline" onClick={onEdit}>Edit permissions</Button></TabsContent>
    </Tabs>}
  </aside>;
}

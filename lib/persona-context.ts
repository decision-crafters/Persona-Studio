import type { CSSProperties } from 'react';
import type { Persona, PersonaData } from './types';
export function personaStyle(persona: Persona): CSSProperties { return { '--persona-accent': persona.accent, '--primary': persona.accent, '--ring': persona.accent } as CSSProperties; }
export function personaContext(data: PersonaData) {
  return { accent: data.persona.accent, reply: data.mockReply, permissions: Object.fromEntries(data.toolSources.flatMap(source => source.tools.map(tool => [`${source.name} · ${tool.name}`, tool.permission === 'off' ? 'Disabled' : tool.permission === 'approval' ? 'Write needs approval' : 'Read-only auto']))) };
}

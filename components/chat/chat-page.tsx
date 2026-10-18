import type { ReactNode } from "react";
import type { Persona } from "@/lib/types";
import { personaStyle } from "@/lib/persona-context";
export function ChatPage({
  persona,
  header,
  transcript,
  composer,
  panel,
}: {
  persona: Persona;
  header: ReactNode;
  transcript: ReactNode;
  composer: ReactNode;
  panel?: ReactNode;
}) {
  return (
    <main className="chat-layout" style={personaStyle(persona)}>
      <div className="chat-main">
        {header}
        {transcript}
        {composer}
      </div>
      {panel}
    </main>
  );
}

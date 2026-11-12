import type { ReactNode } from "react";
import type { Persona } from "@/lib/types";
import { personaStyle } from "@/lib/persona-context";
export function ChatPage({
  persona,
  header,
  banner,
  transcript,
  composer,
  panel,
}: {
  persona: Persona;
  header: ReactNode;
  /** 012: e.g. a scheduled run's banner, between the header and the transcript. */
  banner?: ReactNode;
  transcript: ReactNode;
  composer: ReactNode;
  panel?: ReactNode;
}) {
  return (
    <main className="chat-layout" style={personaStyle(persona)}>
      <div className="chat-main">
        {header}
        {banner}
        {transcript}
        {composer}
      </div>
      {panel}
    </main>
  );
}

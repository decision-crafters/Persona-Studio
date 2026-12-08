import type { ReactNode } from "react";
import type { Persona } from "@/lib/types";
import { personaStyle } from "@/lib/persona-context";
export function ChatPage({
  persona,
  header,
  banner,
  grants,
  transcript,
  composer,
  panel,
}: {
  persona: Persona;
  header: ReactNode;
  /** 012: e.g. a scheduled run's banner, between the header and the transcript. */
  banner?: ReactNode;
  /** 027: "Allowed in this session", under the banner. */
  grants?: ReactNode;
  transcript: ReactNode;
  composer: ReactNode;
  panel?: ReactNode;
}) {
  return (
    <main className="chat-layout" style={personaStyle(persona)}>
      <div className="chat-main">
        {header}
        {banner}
        {grants}
        {transcript}
        {composer}
      </div>
      {panel}
    </main>
  );
}

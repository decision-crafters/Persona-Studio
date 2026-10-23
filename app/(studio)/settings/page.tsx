"use client";
import Link from "next/link";
import { Settings2 } from "lucide-react";
import { useStudio } from "@/components/studio-provider";
import { mockErrorCommand } from "@/lib/mock-data";
export default function SettingsPage() {
  const { data } = useStudio();
  return (
    <main className="editor-page">
      <div className="editor-heading">
        <div>
          <span className="eyebrow">YOUR WORKSPACE</span>
          <h1>Studio settings</h1>
          <p>Your personas, your knowledge, your control.</p>
        </div>
        <Settings2 />
      </div>
      <section className="editor-surface">
        <h3>Mock preview</h3>
        <p>
          Changes stay in this browser session while navigating. A full reload
          resets the studio. No backend, AI model, or MCP server is connected.
        </p>
        <h3>Persona settings</h3>
        <p>
          Configure each persona&apos;s Soul, Knowledge, Memory, Tools, and
          Boundaries in its editor.
        </p>
        {Object.values(data.personas).map(({ persona }) => (
          <div className="tool-setting" key={persona.id}>
            <span>
              {persona.name}
              <small>{persona.identity}</small>
            </span>
            <Link href={`/personas/${persona.id}/edit?tab=tools`}>
              Tools &amp; permissions
            </Link>
          </div>
        ))}
        <h3>Test the chat states</h3>
        <p>
          Send <code>{mockErrorCommand}</code> to simulate an error, then choose
          Retry. Stop interrupts a pending demo response. New conversations
          begin empty.
        </p>
      </section>
    </main>
  );
}

"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PersonaEditor, editorTabs } from "./studio-editor";
import { useStudio } from "./studio-provider";
import { createEmptyPersona } from "@/lib/mock-data";
import { MissingStudioItem } from "./studio-placeholder";
export function StudioEditorRoute({ personaId }: { personaId?: string }) {
  const { data, savePersona } = useStudio();
  const router = useRouter();
  const search = useSearchParams();
  const [empty] = useState(() =>
    createEmptyPersona(
      Object.values(data.personas).map((p) => p.persona),
      "new-persona",
      new Date().toISOString(),
    ),
  );
  const entry = personaId ? data.personas[personaId] : empty;
  const tab = editorTabs.find((t) => t === search.get("tab")) ?? "soul";
  if (!entry) return <MissingStudioItem />;
  return (
    <PersonaEditor
      key={personaId ?? "new"}
      data={entry}
      createMode={!personaId}
      tab={tab}
      onTab={(next) => {
        const params = new URLSearchParams(search.toString());
        params.set("tab", next);
        router.push(
          `${personaId ? `/personas/${personaId}/edit` : "/personas/new"}?${params}`,
          { scroll: false },
        );
      }}
      onCancel={() => router.push("/")}
      onSave={(updated) => {
        const id = personaId ?? crypto.randomUUID();
        savePersona({
          ...updated,
          persona: { ...updated.persona, id },
          knowledge: updated.knowledge.map((s) => ({ ...s, personaId: id })),
          toolSources: updated.toolSources.map((s) => ({
            ...s,
            personaId: id,
          })),
          memories: updated.memories.map((m) => ({ ...m, personaId: id })),
        });
        router.push("/");
      }}
    />
  );
}

"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PersonaEditor, editorTabs } from "./studio-editor";
import { useStudio } from "./studio-provider";
import { createEmptyPersona } from "@/lib/mock-data";
import { MissingStudioItem } from "./studio-placeholder";
import { createPersona, updatePersona } from "@/lib/server/actions/personas";
import type { Persona, PersonaData } from "@/lib/types";

/** Identity and look fields saved to Postgres (T040). */
function patchOf(p: Persona) {
  return {
    name: p.name.trim(),
    identity: p.identity,
    backstory: p.backstory,
    values: p.values.map((v) => v.trim()).filter(Boolean),
    voiceGuide: p.voiceGuide,
    warmth: p.warmth,
    directness: p.directness,
    avatar: p.avatar,
    accent: p.accent,
    boundaries: p.boundaries.map((b) => b.trim()).filter(Boolean),
    chatModel: p.chatModel ?? null,
  };
}

export function StudioEditorRoute({ personaId }: { personaId?: string }) {
  const { data, savePersona } = useStudio();
  const router = useRouter();
  const search = useSearchParams();
  const [error, setError] = useState<string | null>(null);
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

  async function save(updated: PersonaData) {
    setError(null);
    const name = updated.persona.name.trim();
    if (!name) return setError("Add a name before saving.");
    const duplicate = Object.values(data.personas).some(
      (p) =>
        p.persona.id !== personaId &&
        p.persona.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (
      duplicate &&
      !window.confirm(
        `Another persona is already named “${name}”. Save anyway?`,
      )
    )
      return;
    // Demo personas (STUDIO_DEMO_DATA) stay in the session store.
    if (personaId && !entry!.live) {
      savePersona(updated);
      router.push("/studio");
      return;
    }
    const patch = patchOf(updated.persona);
    if (!personaId) {
      // Quick create keeps the server-chosen avatar and accent (US5-1).
      const { avatar: _a, accent: _c, ...fields } = patch;
      const r = await createPersona(fields);
      if (!r.ok) return setError(r.error.message);
      router.push(`/personas/${r.data.id}/edit?tab=knowledge`);
      router.refresh();
      return;
    }
    const r = await updatePersona({ id: personaId, patch });
    if (!r.ok) return setError(r.error.message);
    router.push("/studio");
    router.refresh();
  }

  return (
    <>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <PersonaEditor
        key={personaId ?? "new"}
        data={entry}
        createMode={!personaId}
        tab={tab}
        uploadMode={data.uploadMode}
        onTab={(next) => {
          // 015 US5 (#194, R12): the native history API updates `useSearchParams` at
          // once. router.push made a server round trip per click, so quick switches
          // overlapped and the selected tab lagged behind the one clicked.
          const params = new URLSearchParams(window.location.search);
          params.set("tab", next);
          window.history.pushState(null, "", `?${params}`);
        }}
        onCancel={() => router.push("/studio")}
        onSave={(updated) => void save(updated)}
      />
    </>
  );
}

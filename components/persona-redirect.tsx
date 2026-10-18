"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "./studio-provider";
import { MissingStudioItem } from "./studio-placeholder";
export function PersonaRedirect({ personaId }: { personaId: string }) {
  const { data, createConversation } = useStudio();
  const router = useRouter();
  const started = useRef<string | null>(null);
  const entry = data.personas[personaId];
  useEffect(() => {
    if (!entry || started.current === personaId) return;
    started.current = personaId;
    const latest =
      [...entry.conversations].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      )[0] ?? createConversation(personaId);
    router.replace(`/personas/${personaId}/chat/${latest.id}`);
  }, [entry, personaId, createConversation, router]);
  return entry ? (
    <main className="empty-state" role="status">
      Opening conversation…
    </main>
  ) : (
    <MissingStudioItem />
  );
}

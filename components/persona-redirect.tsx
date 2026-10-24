"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "./studio-provider";
import { MissingStudioItem } from "./studio-placeholder";
import { startConversation } from "@/lib/start-conversation";
export function PersonaRedirect({ personaId }: { personaId: string }) {
  const store = useStudio();
  const router = useRouter();
  const started = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const entry = store.data.personas[personaId];
  useEffect(() => {
    if (!entry || started.current === personaId) return;
    started.current = personaId;
    const latest = [...entry.conversations].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    )[0];
    (latest ? Promise.resolve(latest) : startConversation(entry, store))
      .then((c) => router.replace(`/personas/${personaId}/chat/${c.id}`))
      .catch((e: Error) => setError(e.message));
  }, [entry, personaId, store, router]);
  if (!entry) return <MissingStudioItem />;
  return (
    <main className="empty-state" role="status">
      {error
        ? `Could not open a conversation: ${error}`
        : "Opening conversation…"}
    </main>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "./studio-provider";
import { MissingStudioItem } from "./studio-placeholder";
import { Skeleton } from "./ui/skeleton";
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
  if (error)
    return (
      <main className="empty-state" role="alert">
        Could not open a conversation: {error}
      </main>
    );
  // 015 US5 (#194, R21): a skeleton in the shape of a conversation.
  return (
    <main
      className="loading-skeleton"
      role="status"
      aria-label="Opening conversation"
    >
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-16 w-3/4" />
      <Skeleton className="ml-auto h-12 w-1/2" />
      <Skeleton className="h-20 w-3/4" />
    </main>
  );
}

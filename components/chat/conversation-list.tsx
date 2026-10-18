"use client";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Conversation } from "@/lib/types";
import { cn } from "@/lib/utils";
export function ConversationList({
  conversations,
  activeId,
  onNew,
  onClose,
}: {
  conversations: Conversation[];
  activeId: string;
  onNew: () => void;
  onClose: () => void;
}) {
  return (
    <aside className="context-panel" aria-label="Conversations">
      <header>
        <h2>Conversations</h2>
        <button aria-label="Close conversations" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      <div className="context-body">
        <Button onClick={onNew}>
          <Plus />
          New conversation
        </Button>
        <nav className="flex flex-col gap-2">
          {[...conversations]
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .map((c) => (
              <Link
                key={c.id}
                href={`/personas/${c.personaId}/chat/${c.id}`}
                onClick={onClose}
                className={cn("nav-item", activeId === c.id && "active")}
                aria-current={activeId === c.id ? "page" : undefined}
              >
                <span className="min-w-0 truncate">{c.title}</span>
              </Link>
            ))}
        </nav>
      </div>
    </aside>
  );
}

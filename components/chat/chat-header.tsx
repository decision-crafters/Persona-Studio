"use client";
import Link from "next/link";
import { History, PanelRight } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Portrait } from "@/lib/personas";
import type { Persona } from "@/lib/types";
export function ChatHeader({
  persona,
  historyOpen,
  contextOpen,
  onHistory,
  onContext,
}: {
  persona: Persona;
  historyOpen: boolean;
  contextOpen: boolean;
  onHistory: () => void;
  onContext: () => void;
}) {
  return (
    <header className="chat-header">
      <div className="flex min-w-0 items-center gap-3">
        <Portrait persona={persona} size={42} />
        <div>
          <h1>{persona.name}</h1>
          <p>{persona.identity}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Conversations"
          aria-expanded={historyOpen}
          onClick={onHistory}
        >
          <History />
        </Button>
        <Link
          href={`/personas/${persona.id}/research`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Research
        </Link>
        <Link
          href={`/personas/${persona.id}/edit?tab=soul`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Edit persona
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle persona context"
          aria-expanded={contextOpen}
          onClick={onContext}
        >
          <PanelRight />
        </Button>
      </div>
    </header>
  );
}

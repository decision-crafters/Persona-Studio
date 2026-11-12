"use client";
import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Conversation } from "@/lib/types";
import { cn } from "@/lib/utils";
export function ConversationList({
  conversations,
  activeId,
  onNew,
  onClose,
  onRename,
  onDelete,
}: {
  conversations: Conversation[];
  activeId: string;
  onNew: () => void;
  onClose: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [deleting, setDeleting] = useState<Conversation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      return false;
    } finally {
      setBusy(false);
    }
  }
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
        {error && <p role="alert">{error}</p>}
        <nav className="flex flex-col gap-2">
          {[...conversations]
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .map((c) =>
              editing === c.id ? (
                <form
                  key={c.id}
                  className="flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(() => onRename(c.id, draft)).then(
                      (done) => done && setEditing(null),
                    );
                  }}
                >
                  <Input
                    aria-label="Conversation title"
                    value={draft}
                    maxLength={80}
                    autoFocus
                    disabled={busy}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.stopPropagation();
                        setEditing(null);
                      }
                    }}
                  />
                  <Button type="submit" size="sm" disabled={busy}>
                    Save
                  </Button>
                </form>
              ) : (
                <div key={c.id} className="flex items-center gap-1">
                  <Link
                    href={`/personas/${c.personaId}/chat/${c.id}`}
                    onClick={onClose}
                    className={cn(
                      "nav-item min-w-0 flex-1",
                      activeId === c.id && "active",
                    )}
                    aria-current={activeId === c.id ? "page" : undefined}
                  >
                    <span className="min-w-0 truncate">{c.title}</span>
                    {c.scheduled && (
                      <Badge variant="outline" className="shrink-0">
                        Scheduled
                      </Badge>
                    )}
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Rename ${c.title}`}
                    onClick={() => {
                      setDraft(c.title);
                      setError(null);
                      setEditing(c.id);
                    }}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${c.title}`}
                    onClick={() => {
                      setError(null);
                      setDeleting(c);
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ),
            )}
        </nav>
      </div>
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this conversation?</DialogTitle>
            <DialogDescription>
              “{deleting?.title}” and its messages will be deleted. This can’t
              be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                const target = deleting;
                if (!target) return;
                void run(() => onDelete(target.id)).then(
                  (done) => done && setDeleting(null),
                );
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

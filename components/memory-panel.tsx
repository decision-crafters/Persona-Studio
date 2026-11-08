"use client";
import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  decideMemoryProposal,
  deleteMemory,
  editMemory,
  listMemory,
} from "@/lib/server/actions/memory";
import { MEMORY_TEXT_MAX } from "@/lib/memory-states";
import type { MemoryItem } from "@/lib/types";

/** Accepted and pending memories of a saved persona, from the server (T096, T097). */
export function useMemories(personaId: string, enabled = true) {
  const [memory, setMemory] = useState<{
    proposed: MemoryItem[];
    accepted: MemoryItem[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const r = await listMemory({ personaId });
    if (r.ok) {
      setMemory(r.data);
      setError(null);
    } else setError(r.error.message);
  }, [personaId]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    listMemory({ personaId }).then((r) => {
      if (cancelled) return;
      if (r.ok) setMemory(r.data);
      else setError(r.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [personaId, enabled]);
  return { memory, error, reload };
}

const day = (iso?: string) => (iso ? iso.slice(0, 10) : "");

function Origin({ m, personaId }: { m: MemoryItem; personaId: string }) {
  if (!m.originText) return <span>Origin message no longer available</span>;
  const quote = `From: “${m.originText}”`;
  return m.originConversationId ? (
    <Link href={`/personas/${personaId}/chat/${m.originConversationId}`}>
      {quote}
    </Link>
  ) : (
    <span>{quote}</span>
  );
}

/**
 * G8 (T096): the Memory tab of a saved persona. Accepted memories can be edited or
 * deleted at any time (FR-027); pending proposals are decided one at a time, never in
 * bulk (C-02). Deleted memories stop shaping replies immediately.
 */
export function MemoryPanel({
  personaId,
  personaName,
}: {
  personaId: string;
  personaName: string;
}) {
  const editId = useId();
  const { memory, error: loadError, reload } = useMemories(personaId);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function run(
    id: string,
    action: () => Promise<
      { ok: true } | { ok: false; error: { message: string } }
    >,
    done: string,
  ) {
    setBusy(id);
    setError(null);
    const r = await action();
    setBusy(null);
    if (!r.ok) setError(r.error.message);
    else {
      setNotice(done);
      setEditing(null);
    }
    await reload();
  }

  return (
    <div className="editor-surface memory-panel">
      <h3>Remember with intention.</h3>
      <p>
        {personaName || "Your persona"} can suggest memories in chat. Nothing is
        kept until you accept it, and memories stay private to{" "}
        {personaName || "this persona"}.
      </p>
      {(loadError || error) && (
        <p role="alert" className="text-destructive">
          {loadError ?? error}
        </p>
      )}
      {/* R6 (R4 live check): say it's loading instead of showing empty lists. */}
      {!memory && !loadError && !error && (
        <p role="status">Loading memories…</p>
      )}

      <h4>Accepted memories</h4>
      <ul aria-label="Accepted memories" className="memory-list">
        {memory?.accepted.map((m) => (
          <li key={m.id}>
            {editing?.id === m.id ? (
              <div className="flex flex-col gap-2">
                <label htmlFor={editId} className="text-xs">
                  Memory text
                </label>
                <Textarea
                  id={editId}
                  rows={3}
                  maxLength={MEMORY_TEXT_MAX}
                  value={editing.text}
                  onChange={(e) =>
                    setEditing({ id: m.id, text: e.target.value })
                  }
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={busy === m.id || !editing.text.trim()}
                    onClick={() =>
                      run(
                        m.id,
                        () =>
                          editMemory({ memoryId: m.id, text: editing.text }),
                        "Memory updated.",
                      )
                    }
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <span className="memory-text">{m.text}</span>
                <small className="text-muted-foreground">
                  <Origin m={m} personaId={personaId} /> · accepted{" "}
                  <time dateTime={m.decidedAt}>{day(m.decidedAt)}</time>
                </small>
                <span className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Edit memory: ${m.text}`}
                    onClick={() => setEditing({ id: m.id, text: m.text })}
                  >
                    <Pencil data-icon="inline-start" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Delete memory: ${m.text}`}
                    disabled={busy === m.id}
                    onClick={() =>
                      run(
                        m.id,
                        () => deleteMemory({ memoryId: m.id }),
                        "Memory deleted. It no longer shapes replies.",
                      )
                    }
                  >
                    <Trash2 data-icon="inline-start" />
                    Delete
                  </Button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      {memory && !memory.accepted.length && <p>No accepted memories yet.</p>}

      <h4>Pending proposals</h4>
      <ul aria-label="Pending proposals" className="memory-list">
        {memory?.proposed.map((m) => (
          <li key={m.id}>
            <span className="memory-text">{m.text}</span>
            <small className="text-muted-foreground">
              <Origin m={m} personaId={personaId} /> · proposed{" "}
              <time dateTime={m.createdAt}>{day(m.createdAt)}</time>
            </small>
            <span className="flex gap-2">
              <Button
                size="sm"
                aria-label={`Accept memory: ${m.text}`}
                disabled={busy === m.id}
                onClick={() =>
                  run(
                    m.id,
                    () =>
                      decideMemoryProposal({
                        memoryId: m.id,
                        decision: "accept",
                      }),
                    "Memory accepted.",
                  )
                }
              >
                <Check data-icon="inline-start" />
                Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label={`Reject memory: ${m.text}`}
                disabled={busy === m.id}
                onClick={() =>
                  run(
                    m.id,
                    () =>
                      decideMemoryProposal({
                        memoryId: m.id,
                        decision: "reject",
                      }),
                    "Proposal rejected.",
                  )
                }
              >
                <X data-icon="inline-start" />
                Reject
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {memory && !memory.proposed.length && <p>No pending proposals.</p>}
      <span className="sr-only" role="status" aria-live="polite">
        {notice}
      </span>
    </div>
  );
}

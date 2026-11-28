"use client";
import { useId, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import type { CitationPartData } from "@/lib/chat/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ReplyMarkdown } from "@/components/chat/reply-markdown";

/**
 * The public Try it sandbox (016 US2; contracts/try-page.md). The conversation lives in
 * this component's memory only: nothing is stored, and a reload starts over (R3, FR-011).
 * Each request sends the last messages to /api/demo/chat, which answers with scripted
 * replies from synthetic documents. One question can look something up on Microsoft
 * Learn, which runs only after the visitor approves its card (constitution IV).
 */
type ToolState = {
  query: string;
  token?: string;
  state: "awaiting" | "running" | "done" | "declined" | "failed";
};
type DemoMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  citations: CitationPartData[];
  tool?: ToolState;
};
export type DemoPersonaView = {
  name: string;
  role: string;
  suggestedQuestions: readonly string[];
};

const MAX_MESSAGE = 8000;
const SHOW_COUNT_FROM = 7000;
const MAX_HISTORY = 12;

type Chunk = { type: string } & Record<string, unknown>;

function parseStream(raw: string): Chunk[] {
  return raw
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .flatMap((l) => {
      try {
        return [JSON.parse(l.slice(6)) as Chunk];
      } catch {
        return [];
      }
    });
}

function toMessage(chunks: Chunk[], previous?: ToolState): DemoMessage {
  let text = "";
  const citations: CitationPartData[] = [];
  let tool: ToolState | undefined;
  for (const c of chunks) {
    if (c.type === "text-delta") text += String(c.delta);
    else if (c.type === "data-citation")
      citations.push(c.data as CitationPartData);
    else if (c.type === "tool-input-available")
      tool = {
        query: String((c.input as { query?: unknown })?.query ?? ""),
        state: "awaiting",
      };
    else if (c.type === "tool-approval-request" && tool)
      tool = { ...tool, token: String(c.approvalId) };
    else if (c.type === "tool-output-available" && tool)
      tool = { ...tool, state: "done" };
    else if (c.type === "tool-output-denied" && tool)
      tool = { ...tool, state: "declined" };
    else if (c.type === "tool-output-error" && tool)
      tool = { ...tool, state: "failed" };
  }
  // An answer to a card carries the outcome; keep the card's query.
  if (tool && previous) tool = { ...tool, query: previous.query };
  return {
    id: crypto.randomUUID(),
    role: "assistant",
    text,
    citations,
    tool,
  };
}

export function TrySandbox({ persona }: { persona: DemoPersonaView }) {
  const id = useId();
  const [messages, setMessages] = useState<DemoMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<CitationPartData | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  async function post(
    history: DemoMessage[],
    approval?: { token: string; approved: boolean },
  ): Promise<Chunk[] | null> {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/demo/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: history
            .slice(-MAX_HISTORY)
            .map((m) => ({ role: m.role, text: m.text || "…" })),
          ...(approval ? { approval } : {}),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setNotice(body?.error?.message ?? "Something went wrong. Try again.");
        return null;
      }
      return parseStream(await res.text());
    } catch {
      setNotice("The demo couldn't be reached. Try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const mine: DemoMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: question,
      citations: [],
    };
    const history = [...messages, mine];
    setMessages(history);
    setDraft("");
    const chunks = await post(history);
    if (chunks) setMessages([...history, toMessage(chunks)]);
  }

  async function decide(index: number, approved: boolean) {
    const card = messages[index];
    if (!card.tool?.token || busy) return;
    // The conversation up to the question the card belongs to.
    const history = messages.slice(0, index);
    setMessages((ms) =>
      ms.map((m, i) =>
        i === index && m.tool
          ? {
              ...m,
              tool: { ...m.tool, state: approved ? "running" : "declined" },
            }
          : m,
      ),
    );
    const chunks = await post(history, { token: card.tool.token, approved });
    if (!chunks) {
      setMessages((ms) =>
        ms.map((m, i) =>
          i === index && m.tool
            ? { ...m, tool: { ...m.tool, state: "awaiting" } }
            : m,
        ),
      );
      return;
    }
    const answer = toMessage(chunks, card.tool);
    setMessages((ms) => [
      ...ms.map((m, i) =>
        i === index && m.tool
          ? {
              ...m,
              tool: {
                ...m.tool,
                token: undefined,
                state: answer.tool?.state ?? "done",
              },
            }
          : m,
      ),
      { ...answer, tool: undefined },
    ]);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 place-items-center rounded-full bg-primary font-medium text-primary-foreground"
          >
            LG
          </span>
          <div>
            <h1 className="flex items-center gap-2 text-lg font-medium">
              {persona.name}
              <span className="rounded-sm border border-border px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
                Demo
              </span>
            </h1>
            <p className="text-sm text-muted-foreground">{persona.role}</p>
          </div>
        </div>
        <Link href="/" className="text-sm underline underline-offset-4">
          Back to Persona Studio
        </Link>
      </header>
      <p className="rounded-lg border border-border bg-card p-3 text-sm">
        Scripted replies and synthetic content. Nothing you type is kept.
      </p>

      <section
        aria-label="Demo conversation"
        aria-live="polite"
        className="flex flex-1 flex-col gap-4"
      >
        {messages.length === 0 && (
          <div className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Try asking</h2>
            <div className="flex flex-wrap gap-2">
              {persona.suggestedQuestions.map((q) => (
                <Button
                  key={q}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void send(q)}
                >
                  {q}
                </Button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div
              key={m.id}
              className="self-end rounded-lg bg-secondary px-3 py-2 text-sm"
            >
              <span className="sr-only">You: </span>
              {m.text}
            </div>
          ) : (
            <article
              key={m.id}
              aria-label={`${persona.name} replied`}
              className="flex flex-col gap-3 text-sm"
            >
              <div className="reply-markdown">
                <ReplyMarkdown
                  text={m.text}
                  known={new Set(m.citations.map((c) => c.n))}
                  renderChip={(label) => {
                    const c = m.citations.find((x) => x.n === label)!;
                    return (
                      <span className="citation" key={`${m.id}-${label}`}>
                        <button
                          type="button"
                          className="citation-chip"
                          aria-label={`Citation ${c.n}: ${c.sourceTitle}, ${c.location}`}
                          onClick={() => setOpen(c)}
                        >
                          [{c.n}]
                        </button>
                      </span>
                    );
                  }}
                />
              </div>
              {m.tool && (
                <div
                  role="group"
                  aria-label="Search Microsoft Learn"
                  className="rounded-lg border border-border bg-card p-3"
                >
                  <p className="flex items-center gap-2 font-medium">
                    <Search size={14} aria-hidden /> Search Microsoft Learn
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Search for: <q>{m.tool.query}</q>
                  </p>
                  {m.tool.state === "awaiting" && m.tool.token ? (
                    <div className="mt-3 flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void decide(i, true)}
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void decide(i, false)}
                      >
                        Decline
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-2 text-muted-foreground">
                      {m.tool.state === "running"
                        ? "Searching…"
                        : m.tool.state === "declined"
                          ? "Declined. Nothing was looked up."
                          : m.tool.state === "failed"
                            ? "The search didn't work."
                            : "Searched with your approval."}
                    </p>
                  )}
                </div>
              )}
            </article>
          ),
        )}
        {busy && (
          <p className="text-sm text-muted-foreground">
            {persona.name} is replying…
          </p>
        )}
      </section>

      <p role="status" className="text-sm">
        {notice}
      </p>

      <form
        className="flex flex-col gap-2"
        aria-label={`Ask ${persona.name}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <label htmlFor={`${id}-message`} className="text-sm font-medium">
          Message
        </label>
        <Textarea
          id={`${id}-message`}
          ref={input}
          value={draft}
          maxLength={MAX_MESSAGE}
          rows={3}
          placeholder={`Ask ${persona.name} about Lanternfly Notes…`}
          aria-describedby={
            draft.length >= SHOW_COUNT_FROM ? `${id}-count` : undefined
          }
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(draft);
            }
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <span id={`${id}-count`} className="text-xs text-muted-foreground">
            {draft.length >= SHOW_COUNT_FROM
              ? `${draft.length.toLocaleString("en")} of ${MAX_MESSAGE.toLocaleString("en")} characters`
              : ""}
          </span>
          <Button type="submit" disabled={busy || !draft.trim()}>
            Send
          </Button>
        </div>
      </form>

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogTitle>{open?.sourceTitle}</DialogTitle>
          <DialogDescription>
            {open?.kind === "tool_result"
              ? "From a Microsoft Learn search the visitor approved."
              : open?.location}
          </DialogDescription>
          <p className="demo-passage max-h-[50dvh] overflow-y-auto text-sm leading-relaxed">
            <mark>{open?.passage}</mark>
          </p>
          {open?.kind === "tool_result" && (
            <a
              href={open.location}
              target="_blank"
              rel="noreferrer noopener"
              className="text-sm underline underline-offset-4"
            >
              Open the page on Microsoft Learn
            </a>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}

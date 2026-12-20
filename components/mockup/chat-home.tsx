"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUp, History, PanelRight, ShieldCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Portrait } from "@/lib/personas";
import { MOCK_CHAT, MOCK_PERSONA } from "./fixtures";
import { useMockDraft } from "./draft";

type Line = (typeof MOCK_CHAT)[number] & { passage?: string; cite?: string };

export function MockupChat() {
  const { name, purpose } = useMockDraft();
  const persona = { ...MOCK_PERSONA, name };
  const [lines, setLines] = useState<Line[]>(MOCK_CHAT);
  const [draft, setDraft] = useState("");
  const [openCite, setOpenCite] = useState<string | null>(null);
  const open = lines.find((line) => line.id === openCite && line.cite);
  const latestGrounded = lines.findLast((line) => line.from === "persona")?.id;

  function send() {
    const text = draft.trim();
    if (!text) return;
    const id = `local-${lines.length + 1}`;
    setLines((prev) => [
      ...prev,
      { id, from: "owner", text },
      {
        id: `${id}-reply`,
        from: "persona",
        text: "The transcript can answer from the flood-memory passages. If you ask past those lines, I will say the talk does not cover it.",
        cite: "04:18",
        passage:
          "If you only sample the quiet reach, you will write a gentle story. The memory is in the places that still look disturbed.",
      },
    ]);
    setDraft("");
    setOpenCite(`${id}-reply`);
  }

  return (
    <main className="chat-layout">
      <div className="chat-main">
        <header className="chat-header">
          <div>
            <Portrait persona={persona} size={42} />
            <div>
              <h1>{name}</h1>
              <p>{MOCK_PERSONA.identity}</p>
            </div>
          </div>
          <div>
            <Button variant="ghost" size="icon" aria-label="Conversations">
              <History />
            </Button>
            <Link
              href="/mockup/edit"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Edit persona
            </Link>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Toggle persona context"
              aria-expanded={Boolean(open)}
              onClick={() => setOpenCite(open ? null : "m2")}
            >
              <PanelRight />
            </Button>
          </div>
        </header>

        <div
          className="transcript"
          role="log"
          aria-live="polite"
          aria-relevant="additions"
        >
          <p className="chat-date">A NEW PERSPECTIVE · LIVE</p>
          {lines.map((line) => (
            <article key={line.id}>
              <div className="message-name">
                {line.from === "persona" && (
                  <Portrait persona={persona} size={27} decorative />
                )}
                <span>{line.from === "owner" ? "You" : name}</span>
              </div>
              <p>{line.text}</p>
              {line.cite && (
                <p className="citation">
                  <button
                    type="button"
                    aria-expanded={openCite === line.id}
                    aria-controls={`cite-${line.id}`}
                    onClick={() =>
                      setOpenCite((cur) => (cur === line.id ? null : line.id))
                    }
                  >
                    [{line.cite}]
                  </button>
                </p>
              )}
              {line.from === "persona" && line.id === latestGrounded && (
                <p>Grounded in 1 source</p>
              )}
              {line.from === "persona" && (
                <details className="reply-details">
                  <summary>Details</summary>
                  <dl>
                    <dt>Model</dt>
                    <dd>Demo model</dd>
                    <dt>Tokens</dt>
                    <dd>128 in · 64 out</dd>
                  </dl>
                </details>
              )}
            </article>
          ))}
        </div>

        <form
          className="composer-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <div className="composer">
            <textarea
              aria-label="Message"
              placeholder={`Ask ${name} a question…`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <div className="composer-bottom">
              <span>
                <ShieldCheck size={13} />
                Your knowledge. Your perspective.
              </span>
              <Button
                type="submit"
                size="icon-sm"
                aria-label="Send message"
                disabled={!draft.trim()}
              >
                <ArrowUp />
              </Button>
            </div>
          </div>
          <p className="composer-footnote">
            Every perspective has a source. You’re in control. · Demo model
          </p>
        </form>
      </div>

      {open?.passage && (
        <aside className="context-panel" id={`cite-${open.id}`}>
          <header>
            <h2>Source passage</h2>
            <button type="button" onClick={() => setOpenCite(null)}>
              Close
            </button>
          </header>
          <div className="context-body">
            <h3>How rivers remember a flood</h3>
            <h4>TALK TRANSCRIPT · {open.cite}</h4>
            <p>{open.passage}</p>
            <p>{purpose}</p>
          </div>
        </aside>
      )}
    </main>
  );
}

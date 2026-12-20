"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Message,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { MOCK_CHAT } from "./fixtures";
import { useMockDraft } from "./draft";

type Line = (typeof MOCK_CHAT)[number] & { passage?: string; cite?: string };

export function MockupChat() {
  const [lines, setLines] = useState<Line[]>(MOCK_CHAT);
  const [draft, setDraft] = useState("");
  const [openCite, setOpenCite] = useState<string | null>("m2");
  const { name: personaName, purpose } = useMockDraft();
  const endRef = useRef<HTMLDivElement>(null);
  const skipScroll = useRef(true);

  useEffect(() => {
    if (skipScroll.current) {
      skipScroll.current = false;
      return;
    }
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lines]);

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
    <div className="mock-main-inner mock-chat">
      <header className="mock-row">
        <span className="mock-avatar" aria-hidden="true">
          NC
        </span>
        <div className="mock-stack-sm">
          <h1 className="mock-heading">{personaName}</h1>
          <p className="mock-caption">{purpose}</p>
        </div>
        <Link
          href="/mockup/edit"
          className={buttonVariants({ variant: "outline" })}
        >
          Edit persona
        </Link>
      </header>

      <div
        className="mock-thread"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        {lines.map((line) => (
          <Message
            key={line.id}
            align={line.from === "owner" ? "end" : "start"}
          >
            <MessageContent>
              <MessageHeader>
                {line.from === "owner" ? "You" : personaName}
              </MessageHeader>
              <Bubble
                align={line.from === "owner" ? "end" : "start"}
                variant={line.from === "owner" ? "secondary" : "muted"}
              >
                <BubbleContent>{line.text}</BubbleContent>
              </Bubble>
              {line.cite && (
                <MessageFooter>
                  <Button
                    type="button"
                    variant="link"
                    aria-expanded={openCite === line.id}
                    aria-controls={`cite-${line.id}`}
                    onClick={() =>
                      setOpenCite((cur) => (cur === line.id ? null : line.id))
                    }
                  >
                    Citation {line.cite}
                  </Button>
                </MessageFooter>
              )}
              {line.cite && openCite === line.id && (
                <blockquote className="mock-source" id={`cite-${line.id}`}>
                  <p className="mock-caption">Talk transcript, {line.cite}</p>
                  <p className="mock-body">{line.passage}</p>
                </blockquote>
              )}
            </MessageContent>
          </Message>
        ))}
      </div>

      <form
        className="mock-composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <label className="mock-muted" htmlFor="mock-composer">
          Message {personaName}
        </label>
        <Textarea
          id="mock-composer"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit">Send</Button>
      </form>
      <div ref={endRef} />
    </div>
  );
}

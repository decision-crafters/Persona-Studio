"use client";
import { useState } from "react";
import { ArrowUp, ShieldCheck, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatStatus } from "@/lib/types";
export function Composer({
  name,
  status,
  onSend,
  onStop,
  modeLabel,
  locked = false,
}: {
  name: string;
  status: ChatStatus;
  onSend: (text: string) => void;
  onStop: () => void;
  /** e.g. "Live · deepseek-v4.1-flash" for database personas, "Demo data" otherwise. */
  modeLabel: string;
  /** True while a tool call waits for approval (T076): the reply continues first. */
  locked?: boolean;
}) {
  const [input, setInput] = useState("");
  function send() {
    if (!input.trim() || status === "streaming" || locked) return;
    onSend(input.trim());
    setInput("");
  }
  return (
    <div className="composer-wrap">
      <div className="composer">
        <textarea
          aria-label="Message"
          aria-describedby={locked ? "composer-locked" : undefined}
          disabled={locked}
          placeholder={
            locked ? "Waiting for your approval…" : `Ask ${name} a question…`
          }
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div className="composer-bottom">
          <span>
            <ShieldCheck size={13} />
            Your knowledge. Your perspective.
          </span>
          {status === "streaming" ? (
            <Button size="sm" aria-label="Stop response" onClick={onStop}>
              <Square />
              Stop
            </Button>
          ) : (
            <Button
              size="icon-sm"
              aria-label="Send message"
              disabled={!input.trim() || locked}
              onClick={send}
            >
              <ArrowUp />
            </Button>
          )}
        </div>
      </div>
      {locked && (
        <p id="composer-locked" role="status" className="composer-footnote">
          Waiting for your approval. Approve or decline the request above to
          continue.
        </p>
      )}
      <p className="composer-footnote">
        Every perspective has a source. You’re in control. · {modeLabel}
      </p>
    </div>
  );
}

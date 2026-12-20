"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { MOCK_PERSONA, MOCK_TALK, MOCK_TRANSCRIPT } from "./fixtures";
import { saveMockDraft } from "./draft";

type Step = "link" | "reading" | "draft" | "purpose" | "ready";

export function MockupCreate() {
  const [step, setStep] = useState<Step>("link");
  const [url, setUrl] = useState(MOCK_TALK.url);
  const [name, setName] = useState(MOCK_PERSONA.name);
  const [soul, setSoul] = useState(MOCK_PERSONA.soul);
  const [guide, setGuide] = useState(MOCK_PERSONA.guide);
  const [purpose, setPurpose] = useState(MOCK_PERSONA.purpose);
  const panel = /panel|debate|roundtable/i.test(url);

  function readLink() {
    setStep("reading");
    window.setTimeout(() => setStep("draft"), 700);
  }

  return (
    <main className="editor-page">
      <div className="editor-heading">
        <div>
          <span className="eyebrow">MAKE IT PERSONAL</span>
          <h1>A new perspective</h1>
          <p>
            This mockup does not fetch the link. After a short wait it shows a
            fixture transcript. Nothing is written to the studio. Name and
            purpose stay in this browser tab, including after a reload, so chat
            and the sidebar can show them. Closing the tab clears them.
          </p>
        </div>
      </div>
      <ol className="mock-steps">
        {(
          [
            ["link", "Link"],
            ["draft", "Draft"],
            ["purpose", "Purpose"],
            ["ready", "Chat"],
          ] as const
        ).map(([id, label]) => (
          <li
            key={id}
            aria-current={
              step === id || (step === "reading" && id === "link")
                ? "step"
                : undefined
            }
          >
            {label}
          </li>
        ))}
      </ol>

      {step === "link" && (
        <form
          className="editor-surface"
          onSubmit={(e) => {
            e.preventDefault();
            readLink();
          }}
        >
          <Field>
            <FieldLabel htmlFor="talk-url">YouTube link</FieldLabel>
            <Input
              id="talk-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              autoComplete="off"
            />
            <FieldDescription>
              Fixture only: the mockup does not read YouTube. Use a
              single-speaker talk. {MOCK_TALK.warning}
            </FieldDescription>
          </Field>
          {panel && (
            <p role="status">
              This looks like a panel. The draft would ask who spoke, rather
              than blend the voices.
            </p>
          )}
          <Button type="submit">Read the talk</Button>
        </form>
      )}

      {step === "reading" && (
        <div
          className="editor-surface"
          role="status"
          aria-label="Reading the talk"
        >
          <Skeleton className="mock-skel-title" />
          <Skeleton className="mock-skel-block" />
          <Skeleton className="mock-skel-block" />
        </div>
      )}

      {step === "draft" && (
        <div>
          <div className="editor-surface">
            <div>
              <h2>{MOCK_TALK.title}</h2>
              <Badge variant="secondary">Kept in this tab</Badge>
            </div>
            <p>Speaker: {MOCK_TALK.speaker}</p>
            <Field>
              <FieldLabel htmlFor="persona-name">Name</FieldLabel>
              <Input
                id="persona-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="persona-soul">Soul</FieldLabel>
              <Textarea
                id="persona-soul"
                value={soul}
                onChange={(e) => setSoul(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="persona-guide">Guide</FieldLabel>
              <Textarea
                id="persona-guide"
                value={guide}
                onChange={(e) => setGuide(e.target.value)}
              />
            </Field>
          </div>
          <section
            className="editor-surface"
            aria-labelledby="transcript-title"
          >
            <h2 id="transcript-title">Transcript attached as knowledge</h2>
            {MOCK_TRANSCRIPT.map((line) => (
              <p key={line.t}>
                <span className="citation">{line.t} </span>
                {line.text}
              </p>
            ))}
          </section>
          <Button type="button" onClick={() => setStep("purpose")}>
            Continue
          </Button>
        </div>
      )}

      {step === "purpose" && (
        <form
          className="editor-surface"
          onSubmit={(e) => {
            e.preventDefault();
            saveMockDraft({ name, purpose });
            setStep("ready");
          }}
        >
          <h2>What is this persona for?</h2>
          <p>
            A transcript gives voice and stated positions. Purpose is what keeps
            the persona from becoming a caricature. Keeping it stores the name
            and purpose in this tab only.
          </p>
          <Field>
            <FieldLabel htmlFor="persona-purpose">Purpose</FieldLabel>
            <Textarea
              id="persona-purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              required
            />
          </Field>
          <div className="heading-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep("draft")}
            >
              Back
            </Button>
            <Button type="submit">Keep this purpose</Button>
          </div>
        </form>
      )}

      {step === "ready" && (
        <div className="editor-surface">
          <h2>{name} is ready to talk</h2>
          <p>{purpose}</p>
          <p>
            Research framing: this draft is for study, not a likeness product.
            The name and purpose stay in this tab until you close it. The live
            create form also chooses a chat model; this mockup does not show
            that picker.
          </p>
          <Link href="/mockup/chat" className={buttonVariants()}>
            Open the conversation
          </Link>
        </div>
      )}
    </main>
  );
}

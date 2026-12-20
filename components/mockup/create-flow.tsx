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
    <div className="mock-main-inner mock-stack">
      <p className="mock-kicker">First run</p>
      <h1 className="mock-title">Paste a talk, review a draft, then chat.</h1>
      <p className="mock-muted">
        The link becomes an editable draft with the transcript attached. Nothing
        is written to the studio. Name and purpose stay in this browser tab so
        chat can show them.
      </p>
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
          className="mock-card mock-stack"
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
              Use a single-speaker talk. {MOCK_TALK.warning}
            </FieldDescription>
          </Field>
          {panel && (
            <p className="mock-body" role="status">
              This looks like a panel. The draft would ask who spoke, rather
              than blend the voices.
            </p>
          )}
          <Button type="submit">Read the talk</Button>
        </form>
      )}

      {step === "reading" && (
        <div
          className="mock-card mock-stack"
          role="status"
          aria-label="Reading the talk"
        >
          <Skeleton className="mock-skel-title" />
          <Skeleton className="mock-skel-block" />
          <Skeleton className="mock-skel-block" />
        </div>
      )}

      {step === "draft" && (
        <div className="mock-stack">
          <div className="mock-card mock-stack">
            <div className="mock-row">
              <h2 className="mock-heading">{MOCK_TALK.title}</h2>
              <Badge variant="secondary">Draft, not saved</Badge>
            </div>
            <p className="mock-caption">Speaker: {MOCK_TALK.speaker}</p>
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
            className="mock-card mock-stack"
            aria-labelledby="transcript-title"
          >
            <h2 id="transcript-title" className="mock-heading">
              Transcript attached as knowledge
            </h2>
            {MOCK_TRANSCRIPT.map((line) => (
              <p key={line.t} className="mock-body">
                <span className="mock-cite">{line.t} </span>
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
          className="mock-card mock-stack"
          onSubmit={(e) => {
            e.preventDefault();
            saveMockDraft({ name, purpose });
            setStep("ready");
          }}
        >
          <h2 className="mock-heading">What is this persona for?</h2>
          <p className="mock-muted">
            A transcript gives voice and stated positions. Purpose is what keeps
            the persona from becoming a caricature.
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
          <div className="mock-row">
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
        <div className="mock-card mock-stack">
          <h2 className="mock-heading">{name} is ready to talk</h2>
          <p className="mock-body">{purpose}</p>
          <p className="mock-caption">
            Research framing: this draft is for study, not a likeness product.
          </p>
          <Link href="/mockup/chat" className={buttonVariants()}>
            Open the conversation
          </Link>
        </div>
      )}
    </div>
  );
}

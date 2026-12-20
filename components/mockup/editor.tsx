"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { MOCK_PERSONA, MOCK_TRANSCRIPT } from "./fixtures";
import { saveMockDraft, useMockDraft } from "./draft";

const STEPS = ["Soul", "Guide", "Knowledge", "Tools"] as const;

export function MockupEditor() {
  const saved = useMockDraft();
  const [step, setStep] = useState(0);
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const [soul, setSoul] = useState(MOCK_PERSONA.soul);
  const [warmth, setWarmth] = useState(62);
  const [guide, setGuide] = useState(MOCK_PERSONA.guide);
  const [purposeEdit, setPurposeEdit] = useState<string | null>(null);
  const [web, setWeb] = useState(false);
  const name = nameEdit ?? saved.name;
  const purpose = purposeEdit ?? saved.purpose;

  return (
    <div className="mock-main-inner mock-stack">
      <p className="mock-kicker">Persona editor</p>
      <h1 className="mock-title">Shape {name} in four steps</h1>
      <p className="mock-muted">
        Defaults are already filled. Open a step, adjust what you need, then
        continue.
      </p>
      <ol className="mock-steps">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined}>
            <button type="button" onClick={() => setStep(i)}>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="mock-card mock-stack" aria-labelledby="soul-title">
          <h2 id="soul-title" className="mock-heading">
            Soul
          </h2>
          <Field>
            <FieldLabel htmlFor="edit-name">Name</FieldLabel>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setNameEdit(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="edit-soul">Who this persona is</FieldLabel>
            <Textarea
              id="edit-soul"
              value={soul}
              onChange={(e) => setSoul(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel id="edit-warmth-label">
              Warmth, {warmth} of 100
            </FieldLabel>
            <Slider
              aria-labelledby="edit-warmth-label"
              min={0}
              max={100}
              value={[warmth]}
              onValueChange={(v) =>
                setWarmth(Array.isArray(v) ? (v[0] ?? warmth) : v)
              }
            />
            <FieldDescription>
              A default of 62 keeps the voice warm without becoming familiar.
            </FieldDescription>
          </Field>
        </section>
      )}

      {step === 1 && (
        <section className="mock-card mock-stack" aria-labelledby="guide-title">
          <h2 id="guide-title" className="mock-heading">
            Guide
          </h2>
          <Field>
            <FieldLabel htmlFor="edit-guide">How it should answer</FieldLabel>
            <Textarea
              id="edit-guide"
              value={guide}
              onChange={(e) => setGuide(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="edit-purpose">What it is for</FieldLabel>
            <Textarea
              id="edit-purpose"
              value={purpose}
              onChange={(e) => setPurposeEdit(e.target.value)}
            />
          </Field>
        </section>
      )}

      {step === 2 && (
        <section
          className="mock-card mock-stack"
          aria-labelledby="knowledge-title"
        >
          <h2 id="knowledge-title" className="mock-heading">
            Knowledge
          </h2>
          <p className="mock-muted">
            The talk transcript is already attached. Add more sources later.
          </p>
          {MOCK_TRANSCRIPT.map((line) => (
            <p key={line.t} className="mock-body">
              <span className="mock-cite">{line.t} </span>
              {line.text}
            </p>
          ))}
        </section>
      )}

      {step === 3 && (
        <section className="mock-card mock-stack" aria-labelledby="tools-title">
          <h2 id="tools-title" className="mock-heading">
            Tools
          </h2>
          <p className="mock-muted">
            Tools stay off until you turn them on. This mockup does not call any
            service.
          </p>
          <div className="mock-row">
            <Switch id="edit-web" checked={web} onCheckedChange={setWeb} />
            <label htmlFor="edit-web" className="mock-body">
              Allow a web lookup
            </label>
          </div>
        </section>
      )}

      <div className="mock-row">
        <Button
          type="button"
          variant="outline"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button type="button" onClick={() => setStep((s) => s + 1)}>
            Next step
          </Button>
        ) : (
          <Link
            href="/mockup/chat"
            className={buttonVariants()}
            onClick={() => saveMockDraft({ name, purpose })}
          >
            Return to chat
          </Link>
        )}
      </div>
    </div>
  );
}

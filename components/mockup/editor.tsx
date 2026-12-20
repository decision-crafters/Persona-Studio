"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { ArrowLeft, Plug } from "lucide-react";
import { Portrait } from "@/lib/personas";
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
  const [lookup, setLookup] = useState("off");
  const [create, setCreate] = useState("off");
  const [paused, setPaused] = useState(true);
  const [archive, setArchive] = useState("off");
  const [addNote, setAddNote] = useState(false);
  const name = nameEdit ?? saved.name;
  const purpose = purposeEdit ?? saved.purpose;

  return (
    <main className="editor-page">
      <Link href="/mockup/chat" className="back-link">
        <ArrowLeft size={15} />
        Back to the conversation
      </Link>
      <div className="editor-heading">
        <div>
          <span className="eyebrow">MAKE IT PERSONAL</span>
          <h1>The soul of {name}</h1>
          <p>
            A point of view, grounded in what matters. This mockup uses four
            steps. The live editor has seven tabs: Soul, Knowledge, Memory,
            Tools, Schedules, Boundaries and Versions. Returning to chat keeps
            the name and purpose in this tab.
          </p>
        </div>
      </div>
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
        <section className="editor-surface" aria-labelledby="soul-title">
          <div className="editor-avatar">
            <Portrait persona={{ ...MOCK_PERSONA, name }} size={72} />
            <div>
              <h3>Every persona starts with a point of view.</h3>
              <p>Give yours a name, a voice, and something to stand for.</p>
            </div>
          </div>
          <h2 id="soul-title">Soul</h2>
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
        <section className="editor-surface" aria-labelledby="guide-title">
          <h2 id="guide-title">Guide</h2>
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
        <section className="editor-surface" aria-labelledby="knowledge-title">
          <h2 id="knowledge-title">Knowledge</h2>
          <p>
            The talk transcript is already attached. Add more sources later.
          </p>
          {MOCK_TRANSCRIPT.map((line) => (
            <p key={line.t}>
              <span className="citation">{line.t} </span>
              {line.text}
            </p>
          ))}
        </section>
      )}

      {step === 3 && (
        <section className="editor-surface" aria-labelledby="tools-title">
          <Plug size={28} aria-hidden="true" />
          <h2 id="tools-title">Useful tools. Thoughtful permissions.</h2>
          <p>
            Connect a server when this persona needs to look something up. Every
            call waits for your approval in the chat. A tool that can change
            data can be turned on, and it still waits for approval. This mockup
            does not connect to a real server.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => setAddNote(true)}
          >
            Add server
          </Button>
          {addNote && (
            <p role="status">
              This mockup already shows the fixture server. A live studio would
              ask for the server name and address here.
            </p>
          )}
          <section aria-label="Tool source Field notes">
            <h3>
              Field notes <Badge variant="outline">Connected</Badge>
            </h3>
            <p>Fixture server. Nothing is sent from this mockup.</p>
            <div className="tool-setting">
              <span>
                Look up a note <Badge variant="outline">Read</Badge>
                <small>Find a note by its title and return the text.</small>
              </span>
              <select
                aria-label="Field notes · Look up a note permission"
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
              >
                <option value="approval">Needs approval</option>
                <option value="off">Off</option>
              </select>
            </div>
            <div className="tool-setting">
              <span>
                Create a note <Badge variant="secondary">Can change data</Badge>
                <small>
                  Adds a note. The chat shows the full request, and it runs only
                  if you approve.
                </small>
              </span>
              <select
                aria-label="Field notes · Create a note permission"
                value={create}
                onChange={(e) => setCreate(e.target.value)}
              >
                <option value="approval">Needs approval</option>
                <option value="off">Off</option>
              </select>
            </div>
            <div className="tool-setting">
              <span>
                Search the talk archive <Badge variant="outline">Read</Badge>
                <small>
                  {paused
                    ? "This tool changed since you last reviewed it, so it is paused."
                    : "Search earlier talks. Every search waits for approval."}
                </small>
                {paused && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPaused(false)}
                  >
                    Accept the change
                  </Button>
                )}
              </span>
              <select
                aria-label="Field notes · Search the talk archive permission"
                value={archive}
                disabled={paused}
                onChange={(e) => setArchive(e.target.value)}
              >
                <option value="approval">Needs approval</option>
                <option value="off">Off</option>
              </select>
            </div>
          </section>
        </section>
      )}

      <div className="heading-actions">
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
    </main>
  );
}

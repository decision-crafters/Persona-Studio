import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { MOCK_CHAT, MOCK_PERSONA } from "./fixtures";

export function MockupLanding() {
  const sample = MOCK_CHAT[1];
  return (
    <div className="mock-shell mock-stack">
      <header className="mock-header">
        <Link href="/mockup" className="mock-brand">
          persona studio<span>.</span>
        </Link>
        <Link
          href="/sign-in"
          className={buttonVariants({ variant: "outline" })}
        >
          Sign in
        </Link>
      </header>

      <section className="mock-hero" aria-labelledby="mock-hero-title">
        <div className="mock-stack">
          <p className="mock-kicker">
            Grounded conversations with AI personas.
          </p>
          <h1 id="mock-hero-title" className="mock-title">
            See a persona answer from its sources.
          </h1>
          <p className="mock-body">
            A visitor can watch a cited reply, then start from a talk. The
            studio stays owner-only; this page shows the product.
          </p>
          <div className="mock-row">
            <Link href="/mockup/chat" className={buttonVariants()}>
              Open a sample conversation
            </Link>
            <Link
              href="/mockup/create"
              className={buttonVariants({ variant: "outline" })}
            >
              Start from a talk
            </Link>
          </div>
          <p className="mock-muted">
            Each studio has one owner, who signs in here. This mockup uses
            synthetic people and documents.
          </p>
        </div>
        <figure className="mock-figure">
          <Image
            src="/images/landing-cited-answer.png"
            width={1280}
            height={800}
            alt="A persona answers with a numbered citation, and the cited passage opens beside the reply."
            priority
          />
          <figcaption className="mock-caption">
            The live product: a cited answer with the source passage open.
          </figcaption>
        </figure>
      </section>

      <section
        className="mock-card mock-card-olive"
        aria-labelledby="sample-title"
      >
        <p className="mock-kicker">Example conversation</p>
        <h2 id="sample-title" className="mock-heading">
          {MOCK_PERSONA.name} on flood memory
        </h2>
        <p className="mock-body">{sample.text}</p>
        <p className="mock-cite">Citation {sample.cite}</p>
        <blockquote className="mock-source">
          <p className="mock-caption">From the talk transcript</p>
          <p className="mock-body">{sample.passage}</p>
        </blockquote>
      </section>

      <section className="mock-stack" aria-labelledby="demo-title">
        <h2 id="demo-title" className="mock-heading">
          Half a minute in the studio
        </h2>
        <figure className="mock-figure">
          <video
            muted
            loop
            playsInline
            controls
            poster="/demo/poster.png"
            width={1280}
            height={720}
          >
            <source src="/demo/demo.webm" type="video/webm" />
          </video>
          <figcaption className="mock-caption">
            Silent recording of the studio. Personas and documents are examples.
          </figcaption>
        </figure>
      </section>

      <section className="mock-grid-3" aria-label="What the studio does">
        <article className="mock-card">
          <h3 className="mock-subhead">Citations you can open</h3>
          <p className="mock-muted">Follow a claim to the passage behind it.</p>
        </article>
        <article className="mock-card">
          <h3 className="mock-subhead">You approve lasting changes</h3>
          <p className="mock-muted">
            A persona can propose; nothing sticks until you say so.
          </p>
        </article>
        <article className="mock-card">
          <h3 className="mock-subhead">Talk within a minute</h3>
          <p className="mock-muted">
            Paste a talk, review the draft, then open the chat.
          </p>
        </article>
      </section>
    </div>
  );
}

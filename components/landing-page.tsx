import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCheck,
  Layers,
  Server,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { deployUrl, publicRepoUrl } from "@/lib/repo-url";
import { LandingVideo } from "./landing-video";

/**
 * #187, 016 FR-016: the public repository's address, from NEXT_PUBLIC_REPO_URL. The
 * repository is private until the R12 release (roadmap Q10), so there is no GitHub link,
 * no open-source claim and no Deploy button until it is set to a GitHub repository.
 */
const repoUrl = publicRepoUrl(process.env.NEXT_PUBLIC_REPO_URL);
const deployHref = deployUrl(process.env.NEXT_PUBLIC_REPO_URL);
const features = [
  {
    icon: BookOpen,
    title: "Grounded answers with citations",
    description:
      "Give each persona its own documents and web pages. Follow a citation straight to the source passage behind an answer.",
  },
  {
    icon: CheckCheck,
    title: "Approval on every persona change",
    description:
      "Your personas can evolve, but you stay in control. Review and approve every proposed change before it takes effect.",
  },
  {
    icon: Server,
    title: "Self-host on Vercel with Ollama Cloud",
    description:
      "Your studio, your deployment. Run the app on your own Vercel project and power your conversations with Ollama Cloud.",
  },
];
const steps = [
  {
    title: "Create a persona",
    description: "Give it a perspective, a purpose, and a way of thinking.",
  },
  {
    title: "Add files and links",
    description: "Build its knowledge from the material that matters to you.",
  },
  {
    title: "Chat and check sources",
    description:
      "Explore an idea, then follow the citations back to the evidence.",
  },
];

export function LandingHeader() {
  return (
    <header className="flex items-center justify-between gap-4 border-b border-border py-6">
      <Link
        href="/"
        className="flex items-center gap-2 text-lg font-semibold tracking-tight"
        aria-label="Persona Studio home"
      >
        <Layers className="size-5 text-primary" aria-hidden="true" />
        <span>
          persona{" "}
          <span className="font-normal text-muted-foreground">studio</span>
          <span className="text-primary">.</span>
        </span>
      </Link>
      <nav aria-label="Account" className="flex items-center gap-4 text-sm">
        {repoUrl && (
          <a
            href={repoUrl}
            className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
          >
            GitHub <ArrowUpRight className="size-4" aria-hidden="true" />
          </a>
        )}
        <a
          href="/sign-in"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Sign in
        </a>
      </nav>
    </header>
  );
}

export function LandingHero({ demo = false }: { demo?: boolean }) {
  return (
    <section
      aria-labelledby="hero-title"
      className="grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
    >
      <div className="flex flex-col items-start gap-6">
        <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
          <span
            className="size-1.5 rounded-full bg-primary"
            aria-hidden="true"
          />
          Self-hosted. Grounded in your knowledge.
        </p>
        <h1
          id="hero-title"
          className="text-5xl leading-tight font-medium tracking-tight text-balance sm:text-6xl"
        >
          Good company.
          <br />
          <span className="text-primary">Grounded thinking.</span>
        </h1>
        <p className="text-lg leading-relaxed text-muted-foreground text-pretty">
          Chat with AI personas grounded in their own documents and web pages,
          with citations that take you straight to the source.
        </p>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <a
            href="/sign-in"
            className={buttonVariants({ size: "lg", className: "px-6" })}
          >
            Sign in <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </a>
          {/* 016 FR-013: shown only while the owner has the public demo on. */}
          {demo && (
            <a
              href="/try"
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className: "px-6",
              })}
            >
              Try it
            </a>
          )}
          <a
            href="#how-title"
            className={buttonVariants({
              variant: "outline",
              size: "lg",
              className: "px-6",
            })}
          >
            See how it works
          </a>
          {repoUrl && (
            <a
              href={repoUrl}
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className: "px-6",
              })}
            >
              GitHub <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
            </a>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Each studio has one owner, who signs in here. Persona Studio runs on
          your own deployment, with your own model provider.
        </p>
      </div>
      {/* #188: what the product looks like. Synthetic persona and documents (C-13). */}
      <figure className="flex flex-col gap-3">
        <Image
          src="/images/landing-cited-answer.png"
          width={1280}
          height={800}
          priority
          sizes="(min-width: 1024px) 640px, 100vw"
          alt="A persona answers a question with a numbered citation, and the cited passage from its help document opens highlighted beside the reply."
          className="rounded-xl border border-border shadow-2xl shadow-black/40"
        />
        <figcaption className="text-xs text-muted-foreground">
          A cited answer: the source passage opens beside the reply. Example
          persona and documents are synthetic.
        </figcaption>
      </figure>
    </section>
  );
}

export function LandingFeatures() {
  return (
    <section aria-labelledby="features-title" className="pb-20">
      <div className="mb-7 flex flex-col gap-2">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          A more thoughtful kind of chat
        </p>
        <h2 id="features-title" className="text-2xl font-medium tracking-tight">
          Built on sources. Guided by you.
        </h2>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {features.map(({ icon: Icon, title, description }) => (
          <article
            key={title}
            className="flex flex-col gap-5 rounded-xl border border-border bg-card p-6 sm:p-7"
          >
            <Icon
              className="size-6 text-primary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h3 className="text-lg leading-snug font-medium text-balance">
              {title}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function LandingHowItWorks() {
  return (
    <section
      aria-labelledby="how-title"
      className="border-t border-border py-16 sm:py-20"
    >
      <div className="mb-10 flex flex-col gap-3">
        <p className="text-xs uppercase tracking-widest text-primary">
          From knowledge to conversation
        </p>
        <h2 id="how-title" className="text-3xl font-medium tracking-tight">
          How it works
        </h2>
      </div>
      <ol className="grid gap-8 md:grid-cols-3 md:gap-10">
        {steps.map(({ title, description }, index) => (
          <li key={title} className="flex items-start gap-4">
            <span
              className="mt-1 text-xs tabular-nums text-primary"
              aria-hidden="true"
            >
              0{index + 1}
            </span>
            <div className="flex flex-col gap-2">
              <h3 className="text-base font-medium">{title}</h3>
              <p className="max-w-72 text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const moments = [
  "A persona answers with a numbered citation.",
  "The cited passage opens, highlighted.",
  "Asked something its sources don't cover, it says so.",
  "A tool call waits on an approval card, then runs once approved.",
  "A stated preference becomes a memory proposal, kept only if accepted.",
  "A room of three personas answers in turns and drafts an outcome.",
];

/** 016 US1: the demo video, with a text description of its six moments. */
export function LandingDemo() {
  return (
    <section
      aria-labelledby="demo-title"
      className="grid gap-8 border-t border-border py-16 sm:py-20 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
    >
      <LandingVideo describedBy="demo-description" />
      <div className="flex flex-col gap-4">
        <p className="text-xs uppercase tracking-widest text-primary">
          See it work
        </p>
        <h2 id="demo-title" className="text-3xl font-medium tracking-tight">
          Half a minute in the studio
        </h2>
        <div id="demo-description" className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            A silent recording of the studio. The personas, documents and notes
            are examples, and the replies come from a test model. It shows, in
            order:
          </p>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            {moments.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** 016 US3, FR-016: shown only once the public repository's address is set. */
export function LandingDeploy() {
  if (!deployHref) return null;
  return (
    <section
      aria-labelledby="deploy-title"
      className="flex flex-col items-start gap-4 border-t border-border py-16"
    >
      <h2 id="deploy-title" className="text-2xl font-medium tracking-tight">
        Run your own studio
      </h2>
      <p className="text-sm text-muted-foreground">
        You&apos;ll need a Vercel account and a model provider key.
      </p>
      <a href={deployHref} className={buttonVariants({ size: "lg" })}>
        Deploy with Vercel{" "}
        <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
      </a>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="flex flex-col gap-4 border-t border-border py-7 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <p>Persona Studio</p>
      {repoUrl && (
        <a
          href={repoUrl}
          className="flex items-center gap-1 hover:text-foreground"
        >
          GitHub <ArrowUpRight className="size-3" aria-hidden="true" />
        </a>
      )}
    </footer>
  );
}

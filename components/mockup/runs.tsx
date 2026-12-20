import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MOCK_RUNS } from "./fixtures";

function RunGroup({
  title,
  items,
  empty,
}: {
  title: string;
  items: typeof MOCK_RUNS.needsYou;
  empty: string;
}) {
  return (
    <section
      className="mock-stack"
      aria-labelledby={title.replace(/\s+/g, "-")}
    >
      <h2 id={title.replace(/\s+/g, "-")} className="mock-heading">
        {title}
      </h2>
      {items.length === 0 ? (
        <p className="mock-muted">{empty}</p>
      ) : (
        items.map((run) => (
          <article key={run.id} className="mock-card mock-run">
            <div className="mock-stack-sm">
              <div className="mock-row">
                <h3 className="mock-subhead">{run.title}</h3>
                <Badge variant="secondary">{run.persona}</Badge>
              </div>
              <p className="mock-summary">{run.summary}</p>
            </div>
            <Link
              href="/mockup/chat"
              className={buttonVariants({ variant: "outline" })}
            >
              {run.action}
            </Link>
          </article>
        ))
      )}
    </section>
  );
}

export function MockupRuns() {
  return (
    <div className="mock-main-inner mock-stack">
      <p className="mock-kicker">Runs</p>
      <h1 className="mock-title">What needs you, and what already finished</h1>
      <p className="mock-muted">
        Summaries are plain sentences, kept inside the card. This restyle uses
        the same content width as the other mockup screens.
      </p>
      <RunGroup
        title="Needs you"
        items={MOCK_RUNS.needsYou}
        empty="Nothing is waiting on you."
      />
      <RunGroup
        title="Problems"
        items={MOCK_RUNS.problems}
        empty="No failed runs or paused schedules."
      />
      <RunGroup
        title="History"
        items={MOCK_RUNS.history}
        empty="No finished runs yet."
      />
    </div>
  );
}

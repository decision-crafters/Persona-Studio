"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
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
    <section aria-labelledby={title.replace(/\s+/g, "-")}>
      <h2 id={title.replace(/\s+/g, "-")}>{title}</h2>
      {items.length === 0 ? (
        <p>{empty}</p>
      ) : (
        items.map((run) => (
          <article key={run.id} className="editor-surface">
            <div>
              <div>
                <h3>{run.title}</h3>
                <Badge variant="secondary">{run.persona}</Badge>
              </div>
              <p>{run.summary}</p>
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
  const [showEmpty, setShowEmpty] = useState(false);
  const needsYou = showEmpty ? [] : MOCK_RUNS.needsYou;
  const problems = showEmpty ? [] : MOCK_RUNS.problems;
  const history = showEmpty ? [] : MOCK_RUNS.history;
  return (
    <main className="editor-page">
      <div className="editor-heading">
        <div>
          <span className="eyebrow">RUNS</span>
          <h1>What needs you, and what already finished</h1>
          <p>
            What your scheduled personas did, what&apos;s waiting for you, and
            what went wrong.
          </p>
        </div>
      </div>
      <p>
        <Button
          type="button"
          variant="outline"
          onClick={() => setShowEmpty((value) => !value)}
        >
          {showEmpty ? "Show the sample runs" : "Show the empty states"}
        </Button>
      </p>
      <RunGroup
        title="Needs you"
        items={needsYou}
        empty="Nothing is waiting on you. Open a conversation if a persona asks for approval."
      />
      <RunGroup
        title="Problems"
        items={problems}
        empty="No failed runs or paused schedules. Check a persona’s schedule if a run should have started."
      />
      <RunGroup
        title="History"
        items={history}
        empty="No finished runs yet. Put a persona on a schedule, then come back here."
      />
    </main>
  );
}

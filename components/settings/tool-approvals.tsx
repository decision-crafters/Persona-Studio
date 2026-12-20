"use client";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { getApprovalSummary } from "@/lib/server/actions/approvals";
import type { ApprovalSummary } from "@/lib/server/approvals/service";
import { Skeleton } from "@/components/ui/skeleton";
import { toolDisplayName } from "@/lib/tool-name";

/**
 * Settings → Tool approvals: how many tool cards the owner answered in recent
 * conversations, and how many were repeat reads (a read tool the same persona already had
 * approved earlier in that conversation). Read-only: it changes no approval.
 */
const KIND_TEXT = { read: "Read", write: "Write", unknown: "Unknown" } as const;

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function ScrollTable({
  caption,
  children,
}: {
  caption: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div
      // At 360 px the table scrolls inside this box; the page never scrolls sideways.
      className="relative w-full min-w-0 max-w-full overflow-x-auto"
      role="region"
      aria-labelledby={id}
      tabIndex={0}
    >
      <table className="w-full text-sm">
        <caption id={id} className="text-left">
          {caption}
        </caption>
        {children}
      </table>
    </div>
  );
}

export function ToolApprovals() {
  const id = useId();
  const [data, setData] = useState<ApprovalSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void getApprovalSummary().then((r) => {
      if (!live) return;
      if (r.ok) setData(r.data);
      else setError(r.error.message);
    });
    return () => {
      live = false;
    };
  }, []);

  const t = data?.totals;
  return (
    <section className="editor-surface" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Tool approvals</h3>
      <p>
        How many tool cards you answered in conversations and rooms active in
        the last {data?.days ?? 30} days. A repeat read is a card for a read
        tool you had already approved for the same persona earlier in that
        conversation. This only counts; it changes nothing.
      </p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && (
        <div
          className="tool-approvals-skeleton"
          role="status"
          aria-label="Loading tool approvals"
        >
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {data && t && t.cards + t.withoutCard === 0 && (
        <p>No tool calls in the last {data.days} days.</p>
      )}
      {data && t && t.cards + t.withoutCard > 0 && (
        <>
          {/* 027 FR-018: calls a session grant allowed are counted apart. */}
          <ul aria-label="Totals">
            <li>
              {plural(t.cards, "card", "cards")}: {t.approved} approved,{" "}
              {t.declined} declined or expired, {t.waiting} waiting
            </li>
            <li>{plural(t.repeatReads, "repeat read", "repeat reads")}</li>
            <li>
              {plural(t.withoutCard, "call", "calls")} without a card (
              {data.withoutCardBy.room} in rooms, {data.withoutCardBy.schedule}{" "}
              in schedules, {data.withoutCardBy.session} allowed for a session)
            </li>
          </ul>

          <ScrollTable caption="By tool, most cards first">
            <thead>
              <tr>
                <th scope="col">Tool</th>
                <th scope="col">Server</th>
                <th scope="col">Kind</th>
                <th scope="col">Cards</th>
                <th scope="col">Repeat reads</th>
                <th scope="col">Without a card</th>
              </tr>
            </thead>
            <tbody>
              {data.byTool.map((r) => (
                <tr key={r.toolId}>
                  <th scope="row">{toolDisplayName(r.tool)}</th>
                  <td>{r.server || "—"}</td>
                  <td>{KIND_TEXT[r.kind]}</td>
                  <td>{r.cards}</td>
                  <td>{r.repeatReads}</td>
                  <td>{r.withoutCard}</td>
                </tr>
              ))}
            </tbody>
          </ScrollTable>

          <ScrollTable caption="By conversation, most cards first">
            <thead>
              <tr>
                <th scope="col">Conversation</th>
                <th scope="col">Cards</th>
                <th scope="col">Declined or expired</th>
                <th scope="col">Repeat reads</th>
                <th scope="col">Without a card</th>
              </tr>
            </thead>
            <tbody>
              {data.byConversation.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    <Link href={r.href}>{r.title}</Link>
                    {r.kind === "room" && (
                      <>
                        {" "}
                        <small className="text-muted-foreground">(room)</small>
                      </>
                    )}
                  </th>
                  <td>{r.cards}</td>
                  <td>{r.declined}</td>
                  <td>{r.repeatReads}</td>
                  <td>{r.withoutCard}</td>
                </tr>
              ))}
            </tbody>
          </ScrollTable>
        </>
      )}
    </section>
  );
}

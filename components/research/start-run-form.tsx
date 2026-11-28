"use client";
import { toolDisplayName } from "@/lib/tool-name";
import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { startResearchRun } from "@/lib/server/actions/research";
import {
  finderConsentText,
  grantConsentText,
  readerConsentText,
} from "@/lib/server/runs/research/grant";
import type {
  FinderToolOption,
  ReaderToolOption,
  SearchToolOption,
} from "@/lib/server/runs/engine";

/**
 * Start a research run (007 US1, T037; research R4). The owner asks a question, picks one
 * search tool and the limits, and, for a tool that needs it, gives the run grant in plain
 * words. Nothing starts without that consent.
 */
export function StartRunForm({
  personaId,
  personaName,
  tools,
  readers = [],
  finders = { finders: [], statusTools: [] },
}: {
  personaId: string;
  personaName: string;
  tools: SearchToolOption[];
  /** Optional fallback readers for pages the built-in reader skips (US5). */
  readers?: ReaderToolOption[];
  /** Optional source finders and their status tools (US5). */
  finders?: { finders: FinderToolOption[]; statusTools: FinderToolOption[] };
}) {
  const id = useId();
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState("");
  const [toolId, setToolId] = useState(tools[0]?.toolId ?? "");
  const [maxSearches, setMaxSearches] = useState(5);
  const [maxPages, setMaxPages] = useState(10);
  const [grant, setGrant] = useState(false);
  const [readerToolId, setReaderToolId] = useState("");
  const [readerGrant, setReaderGrant] = useState(false);
  const reader = readers.find((r) => r.toolId === readerToolId);
  const [finderToolId, setFinderToolId] = useState("");
  const [finderStatusToolId, setFinderStatusToolId] = useState("");
  const [finderGrant, setFinderGrant] = useState(false);
  const finder = finders.finders.find((f) => f.toolId === finderToolId);
  const statusOptions = finders.statusTools.filter(
    (t) => t.sourceId === finder?.sourceId,
  );
  const finderStatus = statusOptions.find(
    (t) => t.toolId === finderStatusToolId,
  );
  const finderNeedsGrant = !!(finder?.needsGrant || finderStatus?.needsGrant);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tool = tools.find((t) => t.toolId === toolId);

  if (!tools.length)
    return (
      <section className="editor-surface" aria-labelledby={`${id}-none`}>
        <h2 id={`${id}-none`} className="text-lg font-semibold text-foreground">
          Connect a search tool first
        </h2>
        <p className="text-sm text-foreground">
          {personaName} needs a web search tool to research. Add Tavily (
          <code>https://mcp.tavily.com/mcp/</code>) or Firecrawl (
          <code>https://mcp.firecrawl.dev/v2/mcp</code>) in the Tools tab with
          your API key, and turn its search tool on.
        </p>
        <Link
          href={`/personas/${personaId}/edit?tab=tools`}
          className="text-sm font-medium text-foreground underline underline-offset-4"
        >
          Open the Tools tab
        </Link>
      </section>
    );

  const canStart =
    question.trim().length >= 3 &&
    question.trim().length <= 500 &&
    !!tool &&
    (!tool.needsGrant || grant) &&
    (!reader?.needsGrant || readerGrant) &&
    (!finderNeedsGrant || finderGrant) &&
    !busy;
  // 015 US5 (#194, R23): a disabled Start says what's missing. Wording only; the
  // conditions above are unchanged.
  const q = question.trim().length;
  const missing = busy
    ? null
    : q < 3
      ? "Write a question of at least 3 characters."
      : q > 500
        ? "Shorten the question to 500 characters or fewer."
        : !tool
          ? "Choose a search tool."
          : tool.needsGrant && !grant
            ? "Tick the box to allow the search tool for this run."
            : reader?.needsGrant && !readerGrant
              ? "Tick the box to allow the fallback reader for this run."
              : finderNeedsGrant && !finderGrant
                ? "Tick the box to allow the source finder for this run."
                : null;

  return (
    <form
      className="editor-surface flex flex-col gap-3"
      aria-labelledby={`${id}-title`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canStart) return;
        setBusy(true);
        setError(null);
        try {
          const r = await startResearchRun({
            personaId,
            question: question.trim(),
            ...(scope.trim() ? { scopeNote: scope.trim() } : {}),
            searchToolId: toolId,
            grant: tool?.needsGrant ? grant : undefined,
            maxSearches,
            maxPages,
            ...(readerToolId ? { readerToolId } : {}),
            ...(reader?.needsGrant ? { readerGrant } : {}),
            ...(finderToolId ? { finderToolId } : {}),
            ...(finderStatus
              ? { finderStatusToolId: finderStatus.toolId }
              : {}),
            ...(finderNeedsGrant ? { finderGrant } : {}),
          });
          if (!r.ok) setError(r.error.message);
          else router.push(`/personas/${personaId}/research/${r.data.runId}`);
        } catch {
          setError("Something went wrong. Try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold text-foreground">
        Ask {personaName} to research
      </h2>
      <label htmlFor={`${id}-q`}>Question</label>
      <Textarea
        id={`${id}-q`}
        value={question}
        maxLength={500}
        onChange={(e) => setQuestion(e.target.value)}
      />
      <label htmlFor={`${id}-scope`}>Scope note (optional)</label>
      <Textarea
        id={`${id}-scope`}
        value={scope}
        maxLength={1000}
        onChange={(e) => setScope(e.target.value)}
      />
      <label htmlFor={`${id}-tool`}>Search tool</label>
      <select
        id={`${id}-tool`}
        value={toolId}
        onChange={(e) => {
          setToolId(e.target.value);
          setGrant(false);
        }}
      >
        {tools.map((t) => (
          <option key={t.toolId} value={t.toolId}>
            {toolDisplayName(t.toolName)} · {t.sourceName}
            {t.webSearch ? " (web search)" : ""}
          </option>
        ))}
      </select>
      {!tools.some((t) => t.webSearch) && (
        <p className="text-sm text-foreground">
          None of these tools searches the web. For research on the web, add
          Tavily or Firecrawl in the{" "}
          <Link
            href={`/personas/${personaId}/edit?tab=tools`}
            className="underline underline-offset-4"
          >
            Tools tab
          </Link>
          .
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <label htmlFor={`${id}-s`} className="flex flex-col">
          <small>Searches (1–20)</small>
          <Input
            id={`${id}-s`}
            type="number"
            min={1}
            max={20}
            value={maxSearches}
            onChange={(e) =>
              setMaxSearches(
                Math.min(20, Math.max(1, Number(e.target.value) || 1)),
              )
            }
          />
        </label>
        <label htmlFor={`${id}-p`} className="flex flex-col">
          <small>Pages (1–40)</small>
          <Input
            id={`${id}-p`}
            type="number"
            min={1}
            max={40}
            value={maxPages}
            onChange={(e) =>
              setMaxPages(
                Math.min(40, Math.max(1, Number(e.target.value) || 1)),
              )
            }
          />
        </label>
      </div>
      {finders.finders.length > 0 && (
        <>
          <label htmlFor={`${id}-finder`}>Source finder (optional)</label>
          <select
            id={`${id}-finder`}
            value={finderToolId}
            onChange={(e) => {
              setFinderToolId(e.target.value);
              setFinderStatusToolId("");
              setFinderGrant(false);
            }}
            aria-describedby={`${id}-finder-note`}
          >
            <option value="">None</option>
            {finders.finders.map((f) => (
              <option key={f.toolId} value={f.toolId}>
                {toolDisplayName(f.toolName)} · {f.sourceName}
              </option>
            ))}
          </select>
          <p id={`${id}-finder-note`} className="text-sm text-foreground">
            Called once at the start. Only the pages it suggests are used, and{" "}
            {personaName} still reads and checks each one. It uses the
            tool&apos;s own allowance.
          </p>
          {finder && statusOptions.length > 0 && (
            <>
              <label htmlFor={`${id}-finder-status`}>
                Status tool (for a finder that works in the background)
              </label>
              <select
                id={`${id}-finder-status`}
                value={finderStatusToolId}
                onChange={(e) => {
                  setFinderStatusToolId(e.target.value);
                  setFinderGrant(false);
                }}
              >
                <option value="">None</option>
                {statusOptions.map((t) => (
                  <option key={t.toolId} value={t.toolId}>
                    {toolDisplayName(t.toolName)}
                  </option>
                ))}
              </select>
            </>
          )}
          {finder && finderNeedsGrant && (
            <div className="flex items-start gap-2">
              <input
                id={`${id}-finder-grant`}
                type="checkbox"
                checked={finderGrant}
                onChange={(e) => setFinderGrant(e.target.checked)}
              />
              <label htmlFor={`${id}-finder-grant`}>
                {finderConsentText(finder.toolName, finderStatus?.toolName)}
              </label>
            </div>
          )}
        </>
      )}
      {readers.length > 0 && (
        <>
          <label htmlFor={`${id}-reader`}>Fallback reader (optional)</label>
          <select
            id={`${id}-reader`}
            value={readerToolId}
            onChange={(e) => {
              setReaderToolId(e.target.value);
              setReaderGrant(false);
            }}
            aria-describedby={`${id}-reader-note`}
          >
            <option value="">None</option>
            {readers.map((r) => (
              <option key={r.toolId} value={r.toolId}>
                {toolDisplayName(r.toolName)} · {r.sourceName}
              </option>
            ))}
          </select>
          <p id={`${id}-reader-note`} className="text-sm text-foreground">
            Used only for pages the built-in reader can&apos;t read. Each use
            counts as a page and uses the tool&apos;s own allowance.
          </p>
          {reader?.needsGrant && (
            <div className="flex items-start gap-2">
              <input
                id={`${id}-reader-grant`}
                type="checkbox"
                checked={readerGrant}
                onChange={(e) => setReaderGrant(e.target.checked)}
              />
              <label htmlFor={`${id}-reader-grant`}>
                {readerConsentText(reader.toolName, maxPages)}
              </label>
            </div>
          )}
        </>
      )}
      {tool?.needsGrant && (
        <div className="flex items-start gap-2">
          <input
            id={`${id}-grant`}
            type="checkbox"
            checked={grant}
            onChange={(e) => setGrant(e.target.checked)}
          />
          <label htmlFor={`${id}-grant`}>
            {grantConsentText(tool.toolName, maxSearches)}
          </label>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div>
        <Button
          type="submit"
          disabled={!canStart}
          aria-describedby={missing ? `${id}-missing` : undefined}
        >
          {busy ? "Starting…" : "Start research"}
        </Button>
        {missing && (
          <p
            id={`${id}-missing`}
            className="mt-2 text-sm text-muted-foreground"
          >
            {missing}
          </p>
        )}
      </div>
    </form>
  );
}

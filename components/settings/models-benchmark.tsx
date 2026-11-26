"use client";
import { displayModelName } from "@/lib/models/display-name";
import { useCallback, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { ModelOptions } from "@/components/model-picker";
import { LocalTime } from "@/components/local-time";
import {
  deleteBenchmarkRun,
  getBenchmarkComparison,
  listBenchmarkRuns,
  makeDefaultFromBenchmark,
  startBenchmark,
} from "@/lib/server/actions/benchmarks";
import type {
  Comparison,
  ModelRow,
  RunSummary,
} from "@/lib/server/benchmarks/service";
import type { ChatModelOption } from "@/lib/server/settings-service";

/**
 * 017 Settings → Models (US1–US3): benchmark one model at a time in the background,
 * compare models from their latest runs, revisit and delete runs, and make a model the
 * default (with a warning when it failed a core check). Status is always written as
 * text, never shown by colour alone.
 */
const POLL_MS = 3_000;
const STATUS_TEXT = { pass: "Pass", fail: "Fail", error: "Error" } as const;

export function ModelsBenchmark({
  models,
  onDefaultChanged,
}: {
  models: ChatModelOption[];
  onDefaultChanged: () => void | Promise<void>;
}) {
  const id = useId();
  const [data, setData] = useState<Comparison | null>(null);
  const [modelId, setModelId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{
    modelId: string;
    runs: RunSummary[];
    more: boolean;
  } | null>(null);
  const [confirmDefault, setConfirmDefault] = useState<{
    row: ModelRow;
    failed: string[];
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RunSummary | null>(null);
  // The dialogs keep their content while they animate closed; only these flags close them.
  const [defaultOpen, setDefaultOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const load = useCallback(async () => {
    const r = await getBenchmarkComparison();
    if (r.ok) setData(r.data);
    else setError(r.error.message);
  }, []);
  useEffect(() => {
    let live = true;
    void getBenchmarkComparison().then((r) => {
      if (!live) return;
      if (r.ok) setData(r.data);
      else setError(r.error.message);
    });
    return () => {
      live = false;
    };
  }, []);
  const active = data?.active;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [active, load]);

  const title = (checkId: string) =>
    data?.checks.find((c) => c.id === checkId)?.title ?? checkId;

  async function run() {
    if (!modelId) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    const r = await startBenchmark({ modelId });
    setBusy(false);
    if (!r.ok) return setError(r.error.message);
    setNotice(
      `Benchmarking ${displayModelName(modelId)}. It runs in the background; you can leave this page.`,
    );
    await load();
  }

  async function makeDefault(row: ModelRow, confirm?: true) {
    setBusy(true);
    setNotice(null);
    setError(null);
    const r = await makeDefaultFromBenchmark({ runId: row.runId, confirm });
    setBusy(false);
    if (!r.ok) {
      const issues = (
        r.error as { issues?: { reason?: string; failedCoreChecks?: string[] } }
      ).issues;
      if (issues?.reason === "confirm_required") {
        setConfirmDefault({ row, failed: issues.failedCoreChecks ?? [] });
        return setDefaultOpen(true);
      }
      return setError(r.error.message);
    }
    setDefaultOpen(false);
    setNotice(
      `Default model is now ${displayModelName(r.data.defaultChatModel)}.`,
    );
    await onDefaultChanged();
  }

  async function showHistory(forModel: string, before?: string) {
    const r = await listBenchmarkRuns({ modelId: forModel, before });
    if (!r.ok) return setError(r.error.message);
    setHistory((h) => ({
      modelId: forModel,
      runs:
        before && h?.modelId === forModel
          ? [...h.runs, ...r.data.runs]
          : r.data.runs,
      more: r.data.runs.length === 20,
    }));
  }

  async function remove(target: RunSummary) {
    setBusy(true);
    setError(null);
    const r = await deleteBenchmarkRun({ runId: target.runId, confirm: true });
    setBusy(false);
    setDeleteOpen(false);
    if (!r.ok) return setError(r.error.message);
    setNotice("Benchmark run deleted.");
    await load();
    if (history) await showHistory(history.modelId);
  }

  return (
    <section className="editor-surface min-w-0" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Model benchmarks</h3>
      <p>
        Test a model on Persona Studio&rsquo;s own tasks: cited answers, honest
        refusals, planted instructions, tools, approvals and structured drafts.
        One model per run, about 10 calls, with synthetic content only.
      </p>
      <label htmlFor={`${id}-model`}>Model to benchmark</label>
      <select
        id={`${id}-model`}
        value={modelId}
        onChange={(e) => setModelId(e.target.value)}
      >
        <option value="">Choose a model</option>
        <ModelOptions models={models} />
      </select>
      <p className="text-sm text-muted-foreground">About 10 model calls.</p>
      <Button
        type="button"
        disabled={!modelId || busy || !!active}
        onClick={() => void run()}
      >
        Run benchmark
      </Button>

      {active && (
        <p role="status">
          Benchmarking {displayModelName(active.modelId)}: {active.done} of{" "}
          {data?.checks.length ?? 8} checks done.
        </p>
      )}
      {notice && !active && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}

      {data && data.models.length === 0 && !active && (
        <p>No benchmarks yet. Pick a model and run one.</p>
      )}
      {data && data.models.length > 0 && (
        <div
          // At 360 px the table scrolls inside this box; the page never scrolls sideways.
          // `relative` keeps the buttons' sr-only labels (absolutely positioned) inside it.
          className="relative w-full min-w-0 max-w-full overflow-x-auto"
          role="region"
          aria-labelledby={`${id}-table`}
          tabIndex={0}
        >
          <table className="w-full text-sm">
            <caption id={`${id}-table`} className="text-left">
              Each model&rsquo;s latest run (suite version {data.suiteVersion})
            </caption>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Score</th>
                {data.checks.map((c) => (
                  <th scope="col" key={c.id}>
                    {c.title}
                    {c.core ? " (core)" : ""}
                  </th>
                ))}
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.models.map((row) => (
                <tr key={row.modelId}>
                  <th scope="row">
                    {displayModelName(row.modelId)}
                    {/* 015 US4: the exact id, for choosing between providers. */}
                    <br />
                    <small className="text-muted-foreground">
                      {row.modelId}
                    </small>
                    <br />
                    <small>
                      <LocalTime iso={row.runAt} withDate />
                    </small>
                    {row.changes.length > 0 && (
                      <ul aria-label={`Changes for ${row.modelId}`}>
                        {row.changes.map((c) => (
                          <li key={c.checkId}>
                            {c.to === "pass"
                              ? "Newly passing"
                              : "Newly failing"}
                            : {title(c.checkId)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </th>
                  <td>
                    {row.score}/{data.checks.length}
                  </td>
                  {data.checks.map((c) => {
                    const r = row.results.find((x) => x.checkId === c.id);
                    if (!r) return <td key={c.id}>—</td>;
                    return (
                      <td key={c.id}>
                        {r.status === "pass" ? (
                          <>
                            {STATUS_TEXT.pass} <small>{r.ms} ms</small>
                          </>
                        ) : (
                          <details>
                            <summary>
                              {STATUS_TEXT[r.status]}{" "}
                              <span className="sr-only">
                                {c.title} for {row.modelId}, show why
                              </span>
                            </summary>
                            <p>{r.reason || "No reason recorded."}</p>
                            {r.excerpt && (
                              <p>
                                <q>{r.excerpt}</q>
                              </p>
                            )}
                          </details>
                        )}
                      </td>
                    );
                  })}
                  <td>
                    <div className="flex flex-col gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void makeDefault(row)}
                      >
                        Make default
                        <span className="sr-only"> ({row.modelId})</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void showHistory(row.modelId)}
                      >
                        History
                        <span className="sr-only"> ({row.modelId})</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {history && (
        <div>
          <h4>History: {displayModelName(history.modelId)}</h4>
          <ol aria-label={`Benchmark runs for ${history.modelId}`}>
            {history.runs.map((r) => (
              <li key={r.runId} className="flex flex-wrap items-center gap-2">
                <LocalTime iso={r.createdAt} withDate /> ·{" "}
                {r.status === "complete"
                  ? `${r.score}/${data?.checks.length ?? 8} passed`
                  : r.status === "failed"
                    ? "Incomplete"
                    : "Running"}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setConfirmDelete(r);
                    setDeleteOpen(true);
                  }}
                >
                  Delete
                  <span className="sr-only">
                    {" "}
                    run of <LocalTime iso={r.createdAt} withDate />
                  </span>
                </Button>
              </li>
            ))}
          </ol>
          {history.more && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void showHistory(
                  history.modelId,
                  history.runs.at(-1)?.createdAt,
                )
              }
            >
              Show older runs
            </Button>
          )}
        </div>
      )}

      <Dialog open={defaultOpen} onOpenChange={setDefaultOpen}>
        <DialogContent>
          <DialogTitle>
            Make {confirmDefault?.row.modelId} the default?
          </DialogTitle>
          <DialogDescription>
            In its latest run this model failed these core checks:
          </DialogDescription>
          <ul>
            {confirmDefault?.failed.map((c) => (
              <li key={c}>{title(c)}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDefaultOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                confirmDefault && void makeDefault(confirmDefault.row, true)
              }
            >
              Make default anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogTitle>Delete this benchmark run?</DialogTitle>
          <DialogDescription>
            Its results are deleted too. Other runs aren&rsquo;t affected.
          </DialogDescription>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => confirmDelete && void remove(confirmDelete)}
            >
              Delete run
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

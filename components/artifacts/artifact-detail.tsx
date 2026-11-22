"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReplyMarkdown } from "@/components/chat/reply-markdown";
import { ArtifactDiff } from "@/components/artifacts/artifact-diff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  addArtifactUploadVersion,
  compareArtifactVersionsAction,
  createArtifactTextVersionAction,
  deleteArtifactAction,
  restoreArtifactVersionAction,
} from "@/lib/server/actions/artifacts";
import type {
  ArtifactDetailDTO,
  ArtifactVersionDiffDTO,
  DiffHunkLine,
} from "@/lib/artifacts/types";

const STATUS_LABEL = {
  current: "Active",
  changed: "Changed",
  removed: "Removed",
} as const;

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  return `${Math.round(size / 1024)} KB`;
}

export function ArtifactDetail({ detail }: { detail: ArtifactDetailDTO }) {
  const router = useRouter();
  const { artifact, version, citations, versions, textContent } = detail;
  const text = isText(version.mimeType);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(textContent ?? "");
  const [includeSources, setIncludeSources] = useState(false);
  const [diff, setDiff] = useState<ArtifactVersionDiffDTO | null>(null);
  const [left, setLeft] = useState(String(versions[0]?.version ?? 1));
  const [right, setRight] = useState(String(version.version));
  const [restoreVersion, setRestoreVersion] = useState(String(version.version));
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const known = new Set(citations.map((citation) => citation.n));
  const downloadHref = `/api/artifacts/${artifact.id}/versions/${version.version}/download${
    includeSources && text ? "?includeSources=1" : ""
  }`;

  async function run(
    work: () => Promise<
      { ok: true } | { ok: false; error: { message: string } }
    >,
    success: string,
  ) {
    setBusy(true);
    setError("");
    const result = await work();
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setStatus(success);
    router.refresh();
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6">
      <p>
        <Link href="/artifacts" className="underline-offset-2 hover:underline">
          Artifacts
        </Link>
      </p>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{artifact.title}</h1>
          <p className="text-muted-foreground text-sm">
            {artifact.personaName} · v{version.version} of{" "}
            {artifact.currentVersion} · {version.filename} ·{" "}
            {formatBytes(version.byteSize)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {text ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeSources}
                onChange={(event) => setIncludeSources(event.target.checked)}
              />
              Include sources
            </label>
          ) : null}
          <a
            className="border-input inline-flex h-8 items-center rounded-lg border px-2.5 text-sm"
            href={downloadHref}
          >
            Download
          </a>
          <Button
            type="button"
            variant="destructive"
            onClick={() => setDeleteOpen(true)}
          >
            Delete
          </Button>
        </div>
      </header>
      <p role="status" aria-live="polite">
        {status}
      </p>
      {error ? <p role="alert">{error}</p> : null}

      {text && textContent != null ? (
        version.mimeType.startsWith("text/plain") ? (
          <pre className="overflow-auto rounded-xl border p-4 whitespace-pre-wrap">
            {textContent}
          </pre>
        ) : (
          <ReplyMarkdown
            text={textContent}
            known={known}
            renderChip={(label) => <a href={`#citation-${label}`}>[{label}]</a>}
          />
        )
      ) : (
        <section
          className="rounded-xl border p-4"
          aria-labelledby="file-summary"
        >
          <h2 id="file-summary" className="text-lg font-medium">
            File summary
          </h2>
          <dl className="mt-3 grid grid-cols-[8rem_1fr] gap-2 text-sm">
            <dt>Filename</dt>
            <dd>{version.filename}</dd>
            <dt>Type</dt>
            <dd>{version.mimeType}</dd>
            <dt>Size</dt>
            <dd>{formatBytes(version.byteSize)}</dd>
            <dt>SHA-256</dt>
            <dd className="break-all font-mono text-xs">{version.sha256}</dd>
            <dt>Version</dt>
            <dd>
              v{version.version} · {version.origin}
            </dd>
          </dl>
          <p className="text-muted-foreground mt-3 text-sm">
            This file is stored as-is. Open it with Download. It is not rendered
            as HTML or SVG.
          </p>
        </section>
      )}
      {detail.previewTruncated ? (
        <p>Preview is shortened. Download the file for the full text.</p>
      ) : null}

      <section aria-labelledby="citations-heading">
        <h2 id="citations-heading" className="text-lg font-medium">
          Sources and citations
        </h2>
        {citations.length === 0 ? (
          <p>No sources or citations are attached.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {citations.map((citation) => (
              <li
                key={citation.id}
                id={`citation-${citation.n}`}
                className="rounded-xl border p-3"
              >
                <p className="font-medium">
                  [{citation.n}] {citation.sourceTitle}
                </p>
                <p>
                  <span className="rounded-full border px-2 py-0.5 text-xs">
                    {STATUS_LABEL[citation.status]}
                  </span>
                  {citation.location ? ` · ${citation.location}` : null}
                  {citation.sourceLink ? (
                    <>
                      {" "}
                      ·{" "}
                      <a href={citation.sourceLink} rel="noreferrer">
                        Source link
                      </a>
                    </>
                  ) : null}
                </p>
                {citation.contextBefore ? (
                  <p>{citation.contextBefore}</p>
                ) : null}
                <blockquote className="mt-2 border-l-2 pl-3">
                  <mark>{citation.passage}</mark>
                </blockquote>
                {citation.contextAfter ? <p>{citation.contextAfter}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="history-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="history-heading" className="text-lg font-medium">
          Version history
        </h2>
        <ul>
          {versions.map((item) => (
            <li key={item.id}>
              <Link href={`/artifacts/${artifact.id}?version=${item.version}`}>
                v{item.version} · {item.origin} · {item.filename}
              </Link>
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            const result = await compareArtifactVersionsAction({
              artifactId: artifact.id,
              leftVersion: Number(left),
              rightVersion: Number(right),
            });
            setBusy(false);
            if (!result.ok) {
              setError(result.error.message);
              return;
            }
            setDiff(result.data);
            setStatus("Comparison ready.");
          }}
        >
          <Field>
            <FieldLabel htmlFor="diff-left">Left version</FieldLabel>
            <select
              id="diff-left"
              value={left}
              onChange={(event) => setLeft(event.target.value)}
              className="border-input bg-background h-9 rounded-lg border px-2"
            >
              {versions.map((item) => (
                <option key={item.id} value={item.version}>
                  v{item.version}
                </option>
              ))}
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="diff-right">Right version</FieldLabel>
            <select
              id="diff-right"
              value={right}
              onChange={(event) => setRight(event.target.value)}
              className="border-input bg-background h-9 rounded-lg border px-2"
            >
              {versions.map((item) => (
                <option key={item.id} value={item.version}>
                  v{item.version}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" variant="outline" disabled={busy}>
            Compare
          </Button>
        </form>
        {diff?.mode === "binary" ? (
          <p>
            Binary files are compared by metadata: {diff.left.filename} (
            {formatBytes(diff.left.byteSize)}, {diff.left.sha256.slice(0, 12)}…)
            and {diff.right.filename} ({formatBytes(diff.right.byteSize)},{" "}
            {diff.right.sha256.slice(0, 12)}…).
          </p>
        ) : diff ? (
          <ArtifactDiff
            lines={diff.lines as DiffHunkLine[] | undefined}
            truncated={diff.truncated}
          />
        ) : null}
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () =>
                restoreArtifactVersionAction({
                  artifactId: artifact.id,
                  version: Number(restoreVersion),
                }),
              "Saved a restored copy as a new version.",
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor="restore-version">Restore</FieldLabel>
            <select
              id="restore-version"
              value={restoreVersion}
              onChange={(event) => setRestoreVersion(event.target.value)}
              className="border-input bg-background h-9 rounded-lg border px-2"
            >
              {versions.map((item) => (
                <option key={item.id} value={item.version}>
                  v{item.version}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" variant="outline" disabled={busy}>
            Restore as new version
          </Button>
        </form>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const file = form.get("file");
            if (!(file instanceof File)) return;
            setBusy(true);
            setError("");
            const body = new FormData();
            body.set("personaId", artifact.personaId);
            body.set("file", file);
            body.set("intent", "version");
            const uploaded = await fetch("/api/artifacts/upload", {
              method: "POST",
              body,
            });
            const payload = (await uploaded.json()) as {
              pathname?: string;
              contentType?: string;
              size?: number;
              error?: { message?: string };
            };
            if (!uploaded.ok || !payload.pathname) {
              setBusy(false);
              setError(payload.error?.message ?? "The upload was refused.");
              return;
            }
            const saved = await addArtifactUploadVersion({
              artifactId: artifact.id,
              personaId: artifact.personaId,
              blobPathname: payload.pathname,
              title: artifact.title,
              filename: file.name,
              contentType: payload.contentType || file.type,
              size: payload.size ?? file.size,
            });
            setBusy(false);
            if (!saved.ok) {
              setError(saved.error.message);
              return;
            }
            setStatus(`Uploaded version ${saved.data.version}.`);
            router.refresh();
          }}
        >
          <Field>
            <FieldLabel htmlFor="version-file">Upload new version</FieldLabel>
            <Input
              id="version-file"
              name="file"
              type="file"
              required
              accept=".md,.markdown,.txt,.pdf,text/plain,text/markdown,application/pdf"
            />
          </Field>
          <Button type="submit" variant="outline" disabled={busy}>
            Upload
          </Button>
        </form>
      </section>

      {text ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () =>
                createArtifactTextVersionAction({
                  artifactId: artifact.id,
                  content: draft,
                }),
              "Saved a new version.",
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor="artifact-editor">Edit text</FieldLabel>
            <textarea
              id="artifact-editor"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={12}
              className="border-input bg-background w-full rounded-lg border px-2 py-1"
            />
          </Field>
          <Button type="submit" disabled={busy}>
            Save as new version
          </Button>
        </form>
      ) : null}

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogTitle>Delete this artifact?</DialogTitle>
          <DialogDescription>
            This permanently removes every version and its files. Linked
            research runs and knowledge sources stay.
          </DialogDescription>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => {
                void run(
                  () =>
                    deleteArtifactAction({
                      artifactId: artifact.id,
                      confirm: true,
                    }),
                  "Deleted.",
                ).then(() => router.push("/artifacts"));
              }}
            >
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function isText(mime: string) {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return base === "text/markdown" || base === "text/plain";
}

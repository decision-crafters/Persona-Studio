"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  FileText,
  Globe,
  HardDrive,
  Plus,
  RefreshCw,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addUrlSource,
  listSources,
  refreshUrlSource,
  registerUploadedSource,
  removeSource,
  replaceSource,
  retrySource,
} from "@/lib/server/actions/knowledge";
import { listDriveToolSources } from "@/lib/server/actions/drive";
import type { DriveToolSourceOption } from "@/lib/drive/types";
import type { KnowledgeSource } from "@/lib/types";
import { DrivePickerDialog } from "./drive/drive-picker-dialog";
import { DriveStatus } from "./drive/drive-status";
import { DrivePendingList } from "./drive/drive-pending-list";
import { SaveToDriveDialog } from "./drive/save-to-drive-dialog";
import { plural } from "@/lib/plural";

/**
 * G6 (T051): real knowledge ingestion for a saved persona. Files go to private Blob
 * (presigned upload) or the local dev store, then `registerUploadedSource` queues ingestion.
 * The list polls while anything is queued or processing.
 */
const ACCEPT =
  ".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown";

function contentTypeFor(file: File): string | null {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name))
    return "application/pdf";
  if (/\.(md|markdown)$/i.test(file.name) || file.type === "text/markdown")
    return "text/markdown";
  if (file.type === "text/plain" || /\.txt$/i.test(file.name))
    return "text/plain";
  return null;
}

async function uploadFile(
  file: File,
  ownerPathPrefix: { personaId: string },
  mode: "blob" | "local",
): Promise<string> {
  if (mode === "local") {
    const form = new FormData();
    form.set("file", file);
    form.set("personaId", ownerPathPrefix.personaId);
    const res = await fetch("/api/knowledge/upload", {
      method: "POST",
      body: form,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message ?? "Upload failed");
    return json.pathname as string;
  }
  // The server fills in the owner id in the path check; the client proposes the full path.
  const res = await fetch("/api/knowledge/upload/path", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      personaId: ownerPathPrefix.personaId,
      name: file.name,
    }),
  });
  const { pathname, error } = await res.json();
  if (!res.ok) throw new Error(error?.message ?? "Upload failed");
  const { uploadPresigned } = await import("@vercel/blob/client");
  const blob = await uploadPresigned(pathname, file, {
    access: "private",
    handleUploadUrl: "/api/knowledge/upload",
    clientPayload: JSON.stringify({ personaId: ownerPathPrefix.personaId }),
    contentType: contentTypeFor(file) ?? file.type,
  });
  return blob.pathname;
}

function statusLabel(s: KnowledgeSource): string {
  switch (s.status) {
    case "queued":
      return "Queued";
    case "processing":
      return "Processing…";
    case "ready":
      return `Ready · ${plural(s.passageCount, "passage")}`;
    case "failed":
      return `Failed · ${s.error ?? "Unknown error"}`;
    default:
      return s.status;
  }
}

export function KnowledgePanel({
  personaId,
  initial,
  uploadMode,
  onChange,
}: {
  personaId: string;
  initial: KnowledgeSource[];
  uploadMode: "blob" | "local";
  onChange?: (sources: KnowledgeSource[]) => void;
}) {
  const [sources, setSources] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [showUrl, setShowUrl] = useState(false);
  const [driveSources, setDriveSources] = useState<
    DriveToolSourceOption[] | null
  >(null);
  const [driveOpen, setDriveOpen] = useState(false);
  const [driveHint, setDriveHint] = useState<string | null>(null);
  const [driveVersion, setDriveVersion] = useState(0);
  const [newDriveDoc, setNewDriveDoc] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  async function openDrive() {
    setDriveHint(null);
    const r = await listDriveToolSources({ personaId });
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    setDriveSources(r.data.sources);
    if (!r.data.sources.length) {
      setDriveHint("connect");
      return;
    }
    if (!r.data.sources.some((s) => s.toolsOff.length === 0)) {
      // Every connection's turned-off tools, named by connection when there are several.
      const off = r.data.sources
        .map((d) =>
          r.data.sources.length > 1
            ? `${d.name}: ${d.toolsOff.join(", ")}`
            : d.toolsOff.join(", "),
        )
        .join("; ");
      setDriveHint(
        `Turn on these Google Drive tools in the Tools tab: ${off}.`,
      );
      return;
    }
    setDriveOpen(true);
  }

  async function reload() {
    setDriveVersion((v) => v + 1);
    const r = await listSources({ personaId });
    if (r.ok) {
      const next = r.data.map((d) => ({ ...d }) as KnowledgeSource);
      setSources(next);
      onChangeRef.current?.(next);
    }
  }
  const pending = sources.some(
    (s) => s.status === "queued" || s.status === "processing",
  );
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void reload(), 2000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, personaId]);

  async function run<T>(
    fn: () => Promise<
      | { ok: true; data: T }
      | { ok: false; error: { message: string; issues?: unknown } }
    >,
  ) {
    setError(null);
    setHint(null);
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) {
        setError(r.error.message);
        const issues = r.error.issues as { hint?: string } | undefined;
        if (issues?.hint === "use_tool_source")
          setHint(
            "Workspace links need sign-in. For Google Drive files, use Add from Google Drive. Other workspaces can be connected as tool sources.",
          );
      }
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addFiles(files: File[]) {
    for (const file of files) {
      const contentType = contentTypeFor(file);
      if (!contentType) {
        setError(`${file.name}: choose a PDF, text or Markdown file.`);
        continue;
      }
      await run(async () => {
        const blobPathname = await uploadFile(file, { personaId }, uploadMode);
        return registerUploadedSource({
          personaId,
          blobPathname,
          title: file.name,
          contentType,
          size: file.size,
        });
      });
    }
  }

  return (
    <div className="editor-surface">
      <h3>A grounded perspective starts here.</h3>
      <p>
        Upload PDF, text or Markdown files, or add a public web page. Answers
        cite these sources.
      </p>
      <button
        className="upload-area"
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <Upload />
        <b>{busy ? "Uploading…" : "Drop knowledge here"}</b>
        <span>PDF, text, and Markdown files · or click to browse</span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        aria-label="Upload knowledge files"
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <input
        ref={replaceRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        aria-label="Replace knowledge file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const id = replacing.current;
          e.target.value = "";
          if (!file || !id) return;
          void run(async () => {
            const blobPathname = await uploadFile(
              file,
              { personaId },
              uploadMode,
            );
            return replaceSource({
              sourceId: id,
              blobPathname,
              size: file.size,
            });
          });
        }}
      />
      <Button
        type="button"
        variant="outline"
        onClick={() => setShowUrl(!showUrl)}
      >
        <Plus />
        URL
      </Button>
      <Button type="button" variant="outline" onClick={() => void openDrive()}>
        <HardDrive />
        Add from Google Drive
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => setNewDriveDoc(true)}
      >
        <Plus />
        New Drive document
      </Button>
      {newDriveDoc && (
        <SaveToDriveDialog
          personaId={personaId}
          origin={{ kind: "owner_text" }}
          onOpenChange={(open) => !open && setNewDriveDoc(false)}
        />
      )}
      {driveHint === "connect" ? (
        <p role="note">
          Connect Google Drive as a tool source first, in the{" "}
          <Link
            href={`/personas/${personaId}/edit?tab=tools`}
            className="underline"
          >
            Tools tab
          </Link>
          . The &ldquo;Connecting MCP servers&rdquo; guide has the steps.
        </p>
      ) : driveHint ? (
        <p role="note">{driveHint}</p>
      ) : null}
      {driveSources && driveOpen && (
        <DrivePickerDialog
          personaId={personaId}
          sources={driveSources}
          open={driveOpen}
          onOpenChange={setDriveOpen}
          onAdded={() => void reload()}
        />
      )}
      {showUrl && (
        <div className="flex gap-2">
          <Input
            aria-label="Knowledge URL"
            placeholder="https://example.com/article"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button
            type="button"
            disabled={!url.trim() || busy}
            onClick={() =>
              void run(async () => {
                const r = await addUrlSource({ personaId, url: url.trim() });
                if (r.ok) {
                  setUrl("");
                  setShowUrl(false);
                }
                return r;
              })
            }
          >
            Add URL
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {hint && <p role="note">{hint}</p>}
      <DriveStatus
        personaId={personaId}
        hasDrive={sources.some(
          (s) => s.kind === "drive" && s.status !== "deleted",
        )}
        onChanged={() => void reload()}
      />
      <DrivePendingList
        personaId={personaId}
        version={driveVersion}
        onChanged={() => void reload()}
      />
      {sources
        .filter((s) => s.status !== "deleted")
        .map((source) => (
          <div className="source-row" key={source.id}>
            {source.kind === "url" ? (
              <Globe size={18} />
            ) : source.kind === "drive" ? (
              <HardDrive size={18} aria-label="Google Drive" />
            ) : (
              <FileText size={18} />
            )}
            <div>
              <b>{source.title}</b>
              <small role={source.status === "failed" ? "alert" : "status"}>
                {statusLabel(source)}
              </small>
            </div>
            <div className="flex gap-1">
              {source.status === "failed" && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(() => retrySource({ sourceId: source.id }))
                  }
                >
                  Retry
                </Button>
              )}
              {source.kind === "url" &&
                source.status !== "queued" &&
                source.status !== "processing" && (
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Refresh ${source.title}`}
                    disabled={busy}
                    onClick={() =>
                      void run(() => refreshUrlSource({ sourceId: source.id }))
                    }
                  >
                    <RefreshCw size={14} />
                  </Button>
                )}
              {source.kind === "drive" && source.driveViewUrl && (
                <a
                  className="inline-flex items-center gap-1 px-2 text-sm underline"
                  href={source.driveViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${source.title} in Google Drive`}
                >
                  <ExternalLink size={14} aria-hidden />
                  Drive
                </a>
              )}
              {source.kind !== "url" && source.kind !== "drive" && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    replacing.current = source.id;
                    replaceRef.current?.click();
                  }}
                >
                  Replace
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                aria-label={`Remove ${source.title}`}
                disabled={busy}
                onClick={() =>
                  void run(() => removeSource({ sourceId: source.id }))
                }
              >
                Remove
              </Button>
            </div>
          </div>
        ))}
      {!sources.some((s) => s.status !== "deleted") && (
        <p>No knowledge sources yet.</p>
      )}
    </div>
  );
}

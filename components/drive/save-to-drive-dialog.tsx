"use client";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  confirmDriveDocument,
  listDriveFolders,
  listDriveToolSources,
  prepareDriveDocument,
} from "@/lib/server/actions/drive";
import type { DriveDocumentPreviewDTO, DriveItemDTO } from "@/lib/drive/types";

/**
 * 006 US5 (T050, FR-019–FR-024): Save to Drive. The owner sees the document's name
 * (editable), its folder and its full content, Sources section included, before anything
 * is created. One confirm creates one new file; nothing existing is changed, and a
 * failure says why and isn't retried. Mounted only while open.
 */
export type SaveToDriveOrigin =
  | { kind: "reply"; messageId: string }
  /** 007 T074: a research run's brief, with its sources. */
  | { kind: "brief"; runId: string }
  | { kind: "owner_text" }
  /** 006 US5-3: a persona's proposal the owner approved, already prepared. */
  | { kind: "proposal"; preview: DriveDocumentPreviewDTO };

export function SaveToDriveDialog({
  personaId,
  origin,
  onOpenChange,
  onCreated,
}: {
  personaId: string;
  origin: SaveToDriveOrigin;
  onOpenChange: (open: boolean) => void;
  /** Told the outcome of the one confirm, so a proposal card can show it. */
  onCreated?: (status: "created" | "failed") => void;
}) {
  const [toolSourceId, setToolSourceId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<DriveDocumentPreviewDTO | null>(null);
  const [title, setTitle] = useState("");
  const [folders, setFolders] = useState<DriveItemDTO[]>([]);
  const [parentId, setParentId] = useState<string>("");
  const [busy, setBusy] = useState(true);
  /** A confirm that failed is never retried (FR-023); a new save starts over. */
  const [spent, setSpent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    viewUrl?: string;
    as?: string;
  } | null>(null);

  function applyPreview(r: Awaited<ReturnType<typeof prepareDriveDocument>>) {
    setBusy(false);
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    setPreview(r.data);
    setTitle(r.data.title);
  }

  // Find a Drive connection that can create files; for a reply, prepare right away.
  useEffect(() => {
    let live = true;
    void (async () => {
      const sources = await listDriveToolSources({ personaId });
      if (!live) return;
      const usable = sources.ok
        ? sources.data.sources.find((s) => s.canCreate && !s.toolsOff.length)
        : undefined;
      if (!usable) {
        setBusy(false);
        setError(
          sources.ok && sources.data.sources.length
            ? "Turn on Google Drive's create_file tool in the Tools tab to save documents."
            : "Connect Google Drive as a tool source first, in the Tools tab.",
        );
        return;
      }
      setToolSourceId(usable.toolSourceId);
      const folderList = await listDriveFolders({
        personaId,
        toolSourceId: usable.toolSourceId,
      });
      if (live && folderList.ok) setFolders(folderList.data.folders);
      if (origin.kind === "proposal") {
        if (live) {
          setBusy(false);
          setPreview(origin.preview);
          setTitle(origin.preview.title);
        }
      } else if (origin.kind === "reply") {
        const r = await prepareDriveDocument({
          personaId,
          toolSourceId: usable.toolSourceId,
          origin: "reply",
          messageId: origin.messageId,
        });
        if (live) applyPreview(r);
      } else if (origin.kind === "brief") {
        const r = await prepareDriveDocument({
          personaId,
          toolSourceId: usable.toolSourceId,
          origin: "brief",
          runId: origin.runId,
        });
        if (live) applyPreview(r);
      } else if (live) setBusy(false);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function prepareText() {
    if (!toolSourceId || !text.trim()) return;
    setBusy(true);
    setError(null);
    applyPreview(
      await prepareDriveDocument({
        personaId,
        toolSourceId,
        origin: "owner_text",
        text,
      }),
    );
  }

  async function save() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    const r = await confirmDriveDocument({
      creationId: preview.creationId,
      title: title.trim(),
      parentId: parentId || null,
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.error.message);
      // Already saved or declined elsewhere: this save can't run again either.
      if (r.error.code === "conflict") setSpent(true);
      return;
    }
    onCreated?.(r.data.status);
    if (r.data.status === "failed") {
      setSpent(true);
      setError(
        `${r.data.error ?? "Google Drive didn't create the file."} This save isn't retried: close this and save again to try once more.`,
      );
      return;
    }
    setCreated({ viewUrl: r.data.viewUrl, as: r.data.createdAs });
  }

  const titleOk = title.trim().length >= 1 && title.trim().length <= 200;

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>
          {origin.kind === "owner_text"
            ? "New Drive document"
            : "Save to Drive"}
        </DialogTitle>
        <DialogDescription>
          This creates one new file in your Google Drive. Nothing existing is
          changed, and nothing is created until you press Save.
        </DialogDescription>

        {created ? (
          <p role="status" aria-live="polite">
            Saved to Google Drive
            {created.as === "doc" ? " as a Google Doc" : ""}.{" "}
            {created.viewUrl && (
              <a
                className="inline-flex items-center gap-1 underline"
                href={created.viewUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} aria-hidden />
                Open in Google Drive
              </a>
            )}
          </p>
        ) : (
          <>
            {origin.kind === "owner_text" && !preview && toolSourceId && (
              <label className="grid gap-1">
                <span>Text</span>
                <Textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={8}
                  maxLength={50_000}
                />
              </label>
            )}
            {preview && (
              <>
                <label className="grid gap-1">
                  <span>Name</span>
                  <Input
                    value={title}
                    maxLength={200}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label className="grid gap-1">
                  <span>Folder</span>
                  <select
                    className="rounded-md border bg-background px-2 py-1"
                    value={parentId}
                    onChange={(e) => setParentId(e.target.value)}
                  >
                    <option value="">My Drive</option>
                    {folders.map((f) => (
                      <option key={f.driveId} value={f.driveId}>
                        {f.title}
                      </option>
                    ))}
                  </select>
                </label>
                <section aria-label="Document content" className="grid gap-1">
                  <span>
                    Content
                    {preview.sourceCount
                      ? ` · ${preview.sourceCount} ${preview.sourceCount === 1 ? "source" : "sources"}`
                      : ""}
                  </span>
                  <pre
                    tabIndex={0}
                    className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-md border p-2 text-sm"
                  >
                    {preview.content}
                  </pre>
                </section>
              </>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {busy && (
          <p role="status" aria-live="polite" className="text-sm">
            Preparing…
          </p>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {created ? "Done" : "Cancel"}
          </DialogClose>
          {!created &&
            (preview ? (
              <Button
                type="button"
                disabled={busy || spent || !titleOk}
                onClick={() => void save()}
              >
                Save to Drive
              </Button>
            ) : (
              origin.kind === "owner_text" &&
              toolSourceId && (
                <Button
                  type="button"
                  disabled={busy || !text.trim()}
                  onClick={() => void prepareText()}
                >
                  Preview
                </Button>
              )
            ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, FileText, Folder, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  addDriveFiles,
  addDriveFolder,
  browseDrive,
  previewDriveFolder,
} from "@/lib/server/actions/drive";
import type { DriveItemDTO, DriveToolSourceOption } from "@/lib/drive/types";

/**
 * 006 US1 (T024): browse or search the owner's Google Drive and confirm files to add as
 * knowledge. Only the files the owner ticks are added (FR-002); unsupported, too large
 * and already-added files are labelled and can't be ticked. Keyboard-operable, with
 * status announced in a polite live region (constitution VIII).
 */
const SKIP_LABEL: Record<NonNullable<DriveItemDTO["skipReason"]>, string> = {
  unsupported_type: "Not supported yet",
  too_large: "Too large",
};

const ADD_SKIP_LABEL: Record<string, string> = {
  unsupported_type: "not supported yet",
  too_large: "too large",
  already_added: "already added",
  unreadable: "Drive couldn't give its text",
  not_found: "no longer in your Drive",
};

export function DrivePickerDialog({
  personaId,
  sources,
  open,
  onOpenChange,
  onAdded,
}: {
  personaId: string;
  sources: DriveToolSourceOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
}) {
  const usable = sources.filter((s) => s.toolsOff.length === 0);
  const [toolSourceId, setToolSourceId] = useState(usable[0]?.toolSourceId);
  const [path, setPath] = useState<{ id: string; title: string }[]>([]);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [items, setItems] = useState<DriveItemDTO[]>([]);
  const [next, setNext] = useState<string | undefined>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const folder = path.at(-1);
  type Target = { sourceId?: string; folderId?: string; query?: string };

  const fetchPage = (target: Target, pageToken?: string) =>
    browseDrive({
      personaId,
      toolSourceId: target.sourceId ?? "",
      ...(target.folderId
        ? { folderId: target.folderId }
        : target.query
          ? { query: target.query }
          : {}),
      ...(pageToken ? { pageToken } : {}),
    });

  function apply(r: Awaited<ReturnType<typeof browseDrive>>, append: boolean) {
    setBusy(false);
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    setError(null);
    setItems((prev) => (append ? [...prev, ...r.data.items] : r.data.items));
    setNext(r.data.nextPageToken);
    setStatus(
      `${r.data.items.length} ${r.data.items.length === 1 ? "item" : "items"} shown`,
    );
  }

  /** Loads a page for an owner action (open a folder, search, show more, …). */
  async function load(target: Target, pageToken?: string) {
    if (!target.sourceId) return;
    setBusy(true);
    apply(await fetchPage(target, pageToken), !!pageToken);
  }
  const current = (): Target => ({
    sourceId: toolSourceId,
    folderId: folder?.id,
    query: folder ? undefined : searched || undefined,
  });

  // The dialog mounts when opened, so the first page loads once, after mount.
  useEffect(() => {
    let live = true;
    if (toolSourceId)
      void fetchPage({ sourceId: toolSourceId }).then((r) => {
        if (live) apply(r, false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const nextSet = new Set(prev);
      if (nextSet.has(id)) nextSet.delete(id);
      else nextSet.add(id);
      return nextSet;
    });

  const [preview, setPreview] = useState<{
    add: DriveItemDTO[];
    skip: DriveItemDTO[];
  } | null>(null);

  /** US3-1: what adding the open folder would do, before the owner confirms. */
  async function previewFolder() {
    if (!toolSourceId || !folder) return;
    setBusy(true);
    setError(null);
    const r = await previewDriveFolder({
      personaId,
      toolSourceId,
      folderId: folder.id,
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    setPreview(r.data);
    setStatus(
      `${r.data.add.length} to add, ${r.data.skip.length} skipped. Review, then add the folder.`,
    );
  }

  async function addFolder() {
    if (!toolSourceId || !folder) return;
    setBusy(true);
    setError(null);
    const r = await addDriveFolder({
      personaId,
      toolSourceId,
      folderId: folder.id,
      confirm: true,
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    setPreview(null);
    onAdded();
    onOpenChange(false);
  }

  async function add() {
    if (!toolSourceId || !selected.size) return;
    setBusy(true);
    setError(null);
    const r = await addDriveFiles({
      personaId,
      toolSourceId,
      fileIds: [...selected],
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    const titles = new Map(items.map((i) => [i.driveId, i.title]));
    const skipped = r.data.skipped.map(
      (s) =>
        `${titles.get(s.fileId) ?? "A file"}: ${ADD_SKIP_LABEL[s.reason] ?? s.reason}`,
    );
    setSelected(new Set());
    onAdded();
    if (skipped.length) {
      setStatus(
        `Added ${r.data.added.length}. Skipped ${skipped.length}: ${skipped.join("; ")}.`,
      );
      void load(current());
    } else onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>Add from Google Drive</DialogTitle>
        <DialogDescription>
          Choose files to add to this persona&rsquo;s knowledge. Google Docs,
          PDF, text and Markdown files can be added. Nothing is added until you
          confirm.
        </DialogDescription>

        {usable.length > 1 && (
          <label className="grid gap-1">
            <span>Drive connection</span>
            <select
              className="rounded-md border bg-background px-2 py-1"
              value={toolSourceId}
              onChange={(e) => {
                setToolSourceId(e.target.value);
                setPath([]);
                setSearched("");
                setSelected(new Set());
                void load({ sourceId: e.target.value });
              }}
            >
              {usable.map((s) => (
                <option key={s.toolSourceId} value={s.toolSourceId}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <form
          className="flex gap-2"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            // The dialog is portalled, but React still bubbles submit to the persona
            // editor's form around it, which would save the persona and leave the page.
            e.stopPropagation();
            setPath([]);
            setSearched(query.trim());
            void load({
              sourceId: toolSourceId,
              query: query.trim() || undefined,
            });
          }}
        >
          <Input
            aria-label="Search Drive by file name"
            placeholder="Search by file name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={busy}>
            <Search size={14} aria-hidden />
            Search
          </Button>
        </form>

        <div className="flex items-center gap-2">
          {folder ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const up = path.slice(0, -1);
                  setPath(up);
                  setPreview(null);
                  void load({
                    sourceId: toolSourceId,
                    folderId: up.at(-1)?.id,
                    query: up.length ? undefined : searched || undefined,
                  });
                }}
              >
                <ChevronLeft size={14} aria-hidden />
                Back
              </Button>
              <b>{folder.title}</b>
              {!preview && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void previewFolder()}
                >
                  Add this folder
                </Button>
              )}
            </>
          ) : (
            <b>{searched ? `Results for “${searched}”` : "Recent files"}</b>
          )}
        </div>

        {preview && folder && (
          <section
            aria-label={`Add folder ${folder.title}`}
            className="grid gap-2 rounded-md border p-2"
          >
            <p>
              <b>{preview.add.length}</b>{" "}
              {preview.add.length === 1 ? "file" : "files"} will be added. New
              files that appear in this folder later wait for you to confirm
              them.
            </p>
            <ul aria-label="Files to add" className="grid gap-1">
              {preview.add.map((i) => (
                <li key={i.driveId}>
                  {i.title}
                  {i.alreadyAdded ? " (already added)" : ""}
                </li>
              ))}
            </ul>
            {preview.skip.length > 0 && (
              <>
                <p>Skipped:</p>
                <ul aria-label="Files skipped" className="grid gap-1">
                  {preview.skip.map((i) => (
                    <li key={i.driveId}>
                      {i.title}:{" "}
                      {i.skipReason
                        ? SKIP_LABEL[i.skipReason]
                        : "Not supported yet"}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPreview(null)}
              >
                Back to files
              </Button>
              <Button
                type="button"
                disabled={busy || !preview.add.length}
                onClick={() => void addFolder()}
              >
                Add folder
              </Button>
            </div>
          </section>
        )}

        <ul
          aria-label="Drive files"
          className="grid max-h-72 gap-1 overflow-y-auto"
        >
          {items.map((item) =>
            item.isFolder ? (
              <li key={item.driveId}>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full justify-start"
                  aria-label={`Open folder ${item.title}`}
                  onClick={() => {
                    setPreview(null);
                    setPath((p) => [
                      ...p,
                      { id: item.driveId, title: item.title },
                    ]);
                    void load({
                      sourceId: toolSourceId,
                      folderId: item.driveId,
                    });
                  }}
                >
                  <Folder size={16} aria-hidden />
                  {item.title}
                </Button>
              </li>
            ) : (
              <li key={item.driveId} className="flex items-center gap-2 px-2">
                <input
                  type="checkbox"
                  id={`drive-${item.driveId}`}
                  disabled={!item.supported || item.alreadyAdded}
                  checked={selected.has(item.driveId)}
                  onChange={() => toggle(item.driveId)}
                />
                <FileText size={16} aria-hidden />
                <label htmlFor={`drive-${item.driveId}`} className="grow">
                  {item.title}
                </label>
                {item.alreadyAdded ? (
                  <small>Already added</small>
                ) : item.skipReason ? (
                  <small>{SKIP_LABEL[item.skipReason]}</small>
                ) : null}
              </li>
            ),
          )}
          {!busy && !items.length && !error && <li>No files here.</li>}
        </ul>
        {next && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void load(current(), next)}
          >
            Show more
          </Button>
        )}

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <p role="status" aria-live="polite" className="text-sm">
          {busy ? "Loading…" : status}
        </p>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            disabled={busy || !selected.size}
            onClick={() => void add()}
          >
            {selected.size
              ? `Add ${selected.size} ${selected.size === 1 ? "file" : "files"}`
              : "Add files"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

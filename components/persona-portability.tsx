"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, History, Trash2, Upload } from "lucide-react";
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
  deletePersona,
  exportPersona,
  importPersona,
  listPersonaVersions,
  previewPersonaImport,
} from "@/lib/server/actions/personas";
import type { ImportReview } from "@/lib/persona-format";
import type { PersonaVersionDTO } from "@/lib/server/persona-service";
import { LocalTime } from "@/components/local-time";

/**
 * G9 / 001 T103–T104 (US5, FR-002, FR-005, FR-006): import with a review step, export,
 * the danger zone, and the read-only Versions list. Every action runs on the server as
 * the owner; import is parsed again there, and export never contains credentials.
 */

/** Create mode: choose a persona file, review what will and won't be imported, then create. */
export function ImportPersona() {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [review, setReview] = useState<ImportReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(file: File) {
    setError(null);
    setReview(null);
    const content = await file.text();
    const r = await previewPersonaImport({ text: content });
    if (!r.ok) return setError(r.error.message);
    setText(content);
    setReview(r.data);
  }

  async function create() {
    if (!text) return;
    setBusy(true);
    const r = await importPersona({ text });
    setBusy(false);
    if (!r.ok) return setError(r.error.message);
    router.push(`/personas/${r.data.id}/edit?tab=soul`);
    router.refresh();
  }

  return (
    <div className="import-persona">
      <Button
        type="button"
        variant="outline"
        onClick={() => ref.current?.click()}
      >
        <Upload />
        Import persona file
      </Button>
      <input
        ref={ref}
        className="hidden"
        type="file"
        accept=".json,application/json"
        aria-label="Persona file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void choose(file);
        }}
      />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {review && !review.ok && (
        <p role="alert" className="text-destructive">
          {review.error}
        </p>
      )}
      {review?.ok && (
        <section aria-label="Import review" className="import-review">
          <h3>Review the import: {review.fields.name}</h3>
          <h4>Will be filled in</h4>
          <ul aria-label="Imported fields">
            {review.imported.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {review.unsupported.length > 0 && (
            <>
              <h4>Won&rsquo;t be imported</h4>
              <ul aria-label="Unsupported fields">
                {review.unsupported.map((u) => (
                  <li key={u.field}>
                    <b>{u.field}</b>: {u.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="flex gap-2">
            <Button type="button" disabled={busy} onClick={() => void create()}>
              {busy ? "Creating…" : "Create persona from this file"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReview(null);
                setText(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

/** Edit mode: download the persona file; accepted memories only when ticked. */
export function ExportPersona({ personaId }: { personaId: string }) {
  const id = useId();
  const [withMemory, setWithMemory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setError(null);
    const r = await exportPersona({ id: personaId, includeMemory: withMemory });
    if (!r.ok) return setError(r.error.message);
    const url = URL.createObjectURL(
      new Blob([r.data.json], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = r.data.filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="export-persona flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" onClick={() => void download()}>
        <Download />
        Export persona file
      </Button>
      <label htmlFor={`${id}-memory`} className="flex items-center gap-1">
        <input
          id={`${id}-memory`}
          type="checkbox"
          checked={withMemory}
          onChange={(e) => setWithMemory(e.target.checked)}
        />
        <small>Include accepted memories</small>
      </label>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Edit mode: permanent delete after typing the persona's name (FR-002). */
export function DangerZone({
  personaId,
  personaName,
}: {
  personaId: string;
  personaName: string;
}) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim() === personaName;

  async function remove() {
    setBusy(true);
    setError(null);
    const r = await deletePersona({ id: personaId, confirmName: typed });
    setBusy(false);
    if (!r.ok) return setError(r.error.message);
    setOpen(false);
    router.push("/studio");
    router.refresh();
  }

  return (
    <section aria-label="Danger zone" className="danger-zone">
      <h3>Danger zone</h3>
      <p>Deleting {personaName} is permanent. It can&rsquo;t be undone.</p>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        <Trash2 />
        Delete persona
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setTyped("");
        }}
      >
        <DialogContent>
          <DialogTitle>Delete {personaName} permanently?</DialogTitle>
          <DialogDescription>
            This deletes its conversations, messages, citations, knowledge
            sources and stored files, memories, versions and tool sources. Any
            sign-in that only this persona used is signed out and revoked.
          </DialogDescription>
          <Field>
            <FieldLabel htmlFor={`${id}-confirm`}>
              Type {personaName} to confirm
            </FieldLabel>
            <Input
              id={`${id}-confirm`}
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </Field>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={!matches || busy}
              onClick={() => void remove()}
            >
              {busy ? "Deleting…" : "Delete permanently"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

const ORIGIN: Record<PersonaVersionDTO["origin"], string> = {
  create: "Created",
  user_edit: "Edited",
  import: "Imported",
};

/** Read-only list of saved versions, newest first (FR-005). No restore in phase 1. */
export function VersionsList({ personaId }: { personaId: string }) {
  const [versions, setVersions] = useState<PersonaVersionDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    listPersonaVersions({ personaId }).then((r) => {
      if (!live) return;
      if (r.ok) setVersions(r.data);
      else setError(r.error.message);
    });
    return () => {
      live = false;
    };
  }, [personaId]);

  return (
    <div className="editor-surface">
      <History size={28} />
      <h3>Every saved version.</h3>
      <p>
        A new version is saved each time you change the persona&rsquo;s
        identity. Restoring an earlier version isn&rsquo;t available yet.
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!versions && !error && <p>Loading…</p>}
      {versions && (
        <ol aria-label="Saved versions" className="version-list">
          {versions.map((v) => {
            // 015 US5 (#194, R14): a first version's change list is just "Created".
            const changes = v.changes.filter(
              (c) => c.toLowerCase() !== ORIGIN[v.origin].toLowerCase(),
            );
            return (
              <li key={v.version}>
                <b>Version {v.version}</b> ·{" "}
                <LocalTime iso={v.createdAt} withDate /> · {ORIGIN[v.origin]}
                {changes.length > 0 && <small> · {changes.join(", ")}</small>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

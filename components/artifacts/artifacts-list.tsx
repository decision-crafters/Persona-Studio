"use client";

import { LocalTime } from "@/components/local-time";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Portrait } from "@/lib/personas";
import type { ArtifactSummaryDTO, ArtifactType } from "@/lib/artifacts/types";
import type { AvatarJson } from "@/lib/server/db/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createOwnerMarkdownAction,
  registerUploadedArtifact,
} from "@/lib/server/actions/artifacts";
import { listSources } from "@/lib/server/actions/knowledge";

export type ArtifactPersonaOption = {
  id: string;
  name: string;
  accent: string;
  avatar: AvatarJson;
};

const TYPES: { value: ArtifactType | ""; label: string }[] = [
  { value: "", label: "All types" },
  { value: "markdown", label: "Markdown" },
  { value: "pdf", label: "PDF" },
  { value: "write_tool_file", label: "Write-tool file" },
  { value: "research_brief", label: "Research brief" },
  { value: "book_chapter", label: "Book chapter" },
];

const TYPE_LABEL: Record<ArtifactType, string> = {
  markdown: "Markdown",
  pdf: "PDF",
  write_tool_file: "Write-tool file",
  research_brief: "Research brief",
  book_chapter: "Book chapter",
};

export function ArtifactsList({
  artifacts,
  personas,
  personaId,
  type,
}: {
  artifacts: ArtifactSummaryDTO[];
  personas: ArtifactPersonaOption[];
  personaId?: string;
  type?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const personaById = new Map(personas.map((persona) => [persona.id, persona]));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Artifacts</h1>
          <p className="text-muted-foreground text-sm">
            Files and notes your personas produced, kept with their sources.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setNoteOpen(true)}
          >
            New note
          </Button>
          <Button type="button" onClick={() => setUploadOpen(true)}>
            Upload file
          </Button>
        </div>
      </header>
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
      {/* 015 US5 (#194, R18): filters apply on change, as in the Runs inbox. */}
      <form
        action="/artifacts"
        className="flex flex-wrap items-end gap-3"
        onChange={(event) => {
          const params = new URLSearchParams();
          new FormData(event.currentTarget).forEach((value, key) => {
            if (typeof value === "string" && value) params.set(key, value);
          });
          const query = params.toString();
          router.replace(query ? `/artifacts?${query}` : "/artifacts", {
            scroll: false,
          });
        }}
      >
        <Field>
          <FieldLabel htmlFor="artifact-persona-filter">Persona</FieldLabel>
          <select
            id="artifact-persona-filter"
            name="persona"
            defaultValue={personaId ?? ""}
            className="border-input bg-background h-9 rounded-lg border px-2"
          >
            <option value="">All personas</option>
            {personas.map((persona) => (
              <option key={persona.id} value={persona.id}>
                {persona.name}
              </option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="artifact-type-filter">Type</FieldLabel>
          <select
            id="artifact-type-filter"
            name="type"
            defaultValue={type ?? ""}
            className="border-input bg-background h-9 rounded-lg border px-2"
          >
            {TYPES.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
      </form>
      {artifacts.length === 0 ? (
        <div className="rounded-xl border p-6">
          <h2 className="text-lg font-medium">No artifacts yet</h2>
          <p className="text-muted-foreground mt-2 max-w-prose text-sm">
            Upload a Markdown, text, or PDF file, or write a note. You can also
            save a chat reply or a research brief, and approve a persona&apos;s
            proposal before it is kept.
          </p>
        </div>
      ) : (
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Artifacts</caption>
          <thead>
            <tr className="border-b text-left">
              <th className="py-2 pr-3 font-medium">Title</th>
              <th className="py-2 pr-3 font-medium">Persona</th>
              <th className="py-2 pr-3 font-medium">Type</th>
              <th className="py-2 pr-3 font-medium">Version</th>
              <th className="py-2 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody>
            {artifacts.map((artifact) => {
              const persona = personaById.get(artifact.personaId);
              return (
                <tr key={artifact.id} className="border-b">
                  <td className="py-3 pr-3">
                    <Link
                      href={`/artifacts/${artifact.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {artifact.title}
                    </Link>
                  </td>
                  <td className="py-3 pr-3">
                    <span className="inline-flex items-center gap-2">
                      {persona ? (
                        <Portrait persona={persona} size={22} decorative />
                      ) : null}
                      <span
                        aria-hidden="true"
                        className="inline-block size-2.5 rounded-full"
                        style={{ background: artifact.personaAccent }}
                      />
                      <span>{artifact.personaName}</span>
                    </span>
                  </td>
                  <td className="py-3 pr-3">{TYPE_LABEL[artifact.type]}</td>
                  <td className="py-3 pr-3">v{artifact.currentVersion}</td>
                  <td className="py-3">
                    <LocalTime iso={artifact.updatedAt} withDate />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <UploadDialog
        open={uploadOpen}
        personas={personas}
        onOpenChange={setUploadOpen}
        onDone={(message) => {
          setStatus(message);
          setUploadOpen(false);
          router.refresh();
        }}
      />
      <NoteDialog
        open={noteOpen}
        personas={personas}
        onOpenChange={setNoteOpen}
        onDone={(message) => {
          setStatus(message);
          setNoteOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

function UploadDialog({
  open,
  personas,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  personas: ArtifactPersonaOption[];
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Upload a file</DialogTitle>
        <DialogDescription>
          PDF, plain text, or Markdown. The file is kept as version 1.
        </DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            const form = new FormData(event.currentTarget);
            const file = form.get("file");
            const personaId = String(form.get("personaId") ?? "");
            const title = String(form.get("title") ?? "").trim();
            if (!(file instanceof File) || !personaId || !title) return;
            setBusy(true);
            setError("");
            const body = new FormData();
            body.set("personaId", personaId);
            body.set("file", file);
            body.set("intent", "create");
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
            const saved = await registerUploadedArtifact({
              personaId,
              blobPathname: payload.pathname,
              title,
              filename: file.name,
              contentType: payload.contentType || file.type,
              size: payload.size ?? file.size,
            });
            setBusy(false);
            if (!saved.ok) {
              setError(saved.error.message);
              return;
            }
            onDone(`Saved ${title} as version ${saved.data.version}.`);
          }}
        >
          <Field>
            <FieldLabel htmlFor="upload-persona">Persona</FieldLabel>
            <select
              id="upload-persona"
              name="personaId"
              required
              className="border-input bg-background h-9 rounded-lg border px-2"
            >
              {personas.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.name}
                </option>
              ))}
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="upload-title">Title</FieldLabel>
            <Input id="upload-title" name="title" required maxLength={200} />
          </Field>
          <Field>
            <FieldLabel htmlFor="upload-file">File</FieldLabel>
            <Input
              id="upload-file"
              name="file"
              type="file"
              required
              accept=".md,.markdown,.txt,.pdf,text/plain,text/markdown,application/pdf"
            />
          </Field>
          {error ? <p role="alert">{error}</p> : null}
          <Button type="submit" disabled={busy}>
            {busy ? "Uploading…" : "Save to Artifacts"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NoteDialog({
  open,
  personas,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  personas: ArtifactPersonaOption[];
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<{ id: string; title: string }[]>([]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>New note</DialogTitle>
        <DialogDescription>
          A Markdown note. You can cite one ready knowledge source.
        </DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            const form = new FormData(event.currentTarget);
            const personaId = String(form.get("personaId") ?? "");
            const title = String(form.get("title") ?? "");
            const content = String(form.get("content") ?? "");
            const sourceId = String(form.get("sourceId") ?? "");
            setBusy(true);
            setError("");
            const saved = await createOwnerMarkdownAction({
              personaId,
              title,
              content,
              ...(sourceId ? { sourceId } : {}),
            });
            setBusy(false);
            if (!saved.ok) {
              setError(saved.error.message);
              return;
            }
            onDone(`Saved ${title.trim()} as version 1.`);
          }}
        >
          <Field>
            <FieldLabel htmlFor="note-persona">Persona</FieldLabel>
            <select
              id="note-persona"
              name="personaId"
              required
              className="border-input bg-background h-9 rounded-lg border px-2"
              onChange={async (event) => {
                const listed = await listSources({
                  personaId: event.target.value,
                });
                setSources(
                  listed.ok
                    ? listed.data
                        .filter((source) => source.status === "ready")
                        .map((source) => ({
                          id: source.id,
                          title: source.title,
                        }))
                    : [],
                );
              }}
            >
              {personas.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.name}
                </option>
              ))}
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="note-title">Title</FieldLabel>
            <Input id="note-title" name="title" required maxLength={200} />
          </Field>
          <Field>
            <FieldLabel htmlFor="note-body">Note</FieldLabel>
            <textarea
              id="note-body"
              name="content"
              required
              rows={6}
              className="border-input bg-background w-full rounded-lg border px-2 py-1"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="note-source">
              Cite a source (optional)
            </FieldLabel>
            <select
              id="note-source"
              name="sourceId"
              className="border-input bg-background h-9 rounded-lg border px-2"
            >
              <option value="">No citation</option>
              {sources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.title}
                </option>
              ))}
            </select>
          </Field>
          {error ? <p role="alert">{error}</p> : null}
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save note"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

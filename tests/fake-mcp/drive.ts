/**
 * A fake Google Drive MCP server for 006 (tests and local checks).
 *
 * It mirrors the eight tools of Google's Drive MCP server with the input shapes,
 * annotations and `File` fields in specs/006-workspace-knowledge-sources/research.md
 * ("Facts about Google's Drive MCP server"). Results carry `structuredContent` and the
 * same JSON as text content. All file names and text are synthetic.
 *
 * Tests mutate `state.files` directly to simulate edits, trash, lost access and new
 * files, and flip `state.fail` to simulate errors.
 */

export type FakeDriveFile = {
  id: string;
  title: string;
  mimeType: string;
  parentId?: string;
  modifiedTime: string;
  /** Text returned by read_file_content (and, base64, by download_file_content). */
  text?: string;
  fileSize?: number;
  trashed?: boolean;
  /** The owner lost access: metadata and reads answer "permission denied". */
  accessRemoved?: boolean;
};

export type FakeDriveFailure =
  | "rate_limited"
  | "quota"
  | "unavailable"
  /** A 403 for every call, as when the account can't use Drive's MCP server. */
  | "forbidden"
  | "text_unsupported"
  /** Answers with a result whose shape doesn't match Google's (tests validation). */
  | "malformed";

export type FakeDriveOptions = {
  files?: FakeDriveFile[];
};

export type FakeDriveState = {
  files: Map<string, FakeDriveFile>;
  /** Makes every tools/call fail this way until cleared. */
  fail: FakeDriveFailure | null;
  /** Files created through create_file or copy_file, in order. */
  created: FakeDriveFile[];
  nextId: number;
};

export const FOLDER = "application/vnd.google-apps.folder";
export const GOOGLE_DOC = "application/vnd.google-apps.document";
export const GOOGLE_SHEET = "application/vnd.google-apps.spreadsheet";

const T0 = "2026-11-01T10:00:00.000Z";

/** A small synthetic Drive: a folder with a doc, a PDF, a markdown file and a sheet. */
export const DEFAULT_DRIVE_FILES: FakeDriveFile[] = [
  {
    id: "folderLighthouse01",
    title: "Lighthouse research",
    mimeType: FOLDER,
    parentId: "root",
    modifiedTime: T0,
  },
  {
    id: "docLighthouseLog01",
    title: "Keeper's log",
    mimeType: GOOGLE_DOC,
    parentId: "folderLighthouse01",
    modifiedTime: T0,
    text: "The keeper's log records that the lamp was relit on 3 May 1923 after the storm.",
  },
  {
    id: "pdfLighthouseMap01",
    title: "Harbor map.pdf",
    mimeType: "application/pdf",
    parentId: "folderLighthouse01",
    modifiedTime: T0,
    text: "The harbor map shows the breakwater was extended by 40 meters in 1931.",
  },
  {
    id: "mdLighthouseNote01",
    title: "Notes.md",
    mimeType: "text/markdown",
    parentId: "folderLighthouse01",
    modifiedTime: T0,
    text: "# Notes\n\nThe fog bell was replaced by a horn in 1950.",
  },
  {
    id: "sheetLighthouse001",
    title: "Visitor counts",
    mimeType: GOOGLE_SHEET,
    parentId: "folderLighthouse01",
    modifiedTime: T0,
    text: "Year,Visitors\n1950,1200",
  },
  {
    id: "txtOrchardNotes01",
    title: "Orchard notes.txt",
    mimeType: "text/plain",
    parentId: "root",
    modifiedTime: T0,
    text: "The orchard has 42 apple trees.",
  },
];

export function createDriveState(
  options: FakeDriveOptions = {},
): FakeDriveState {
  const files = new Map<string, FakeDriveFile>();
  for (const f of options.files ?? DEFAULT_DRIVE_FILES)
    files.set(f.id, { ...f });
  return { files, fail: null, created: [], nextId: 1 };
}

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const WRITE = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
};
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const str = { type: "string" };
const int = { type: "integer" };
const bool = { type: "boolean" };

export function driveToolList() {
  return [
    {
      name: "search_files",
      description: "Search Drive files.",
      inputSchema: obj({
        query: str,
        pageToken: str,
        pageSize: int,
        excludeContentSnippets: bool,
      }),
      annotations: READ,
    },
    {
      name: "get_file_metadata",
      description: "Get a file's metadata.",
      inputSchema: obj({ fileId: str, excludeContentSnippets: bool }, [
        "fileId",
      ]),
      annotations: READ,
    },
    {
      name: "read_file_content",
      description: "Read a file's content as text.",
      inputSchema: obj({ fileId: str, includeComments: bool }, ["fileId"]),
      annotations: READ,
    },
    {
      name: "download_file_content",
      description: "Download a file's content.",
      inputSchema: obj({ fileId: str, exportMimeType: str }, ["fileId"]),
      annotations: READ,
    },
    {
      name: "list_recent_files",
      description: "List recent files.",
      inputSchema: obj({
        orderBy: str,
        pageToken: str,
        pageSize: int,
        excludeContentSnippets: bool,
      }),
      annotations: READ,
    },
    {
      name: "get_file_permissions",
      description: "Get a file's permissions.",
      inputSchema: obj({ fileId: str }, ["fileId"]),
      annotations: READ,
    },
    {
      name: "create_file",
      description: "Create a new file.",
      inputSchema: obj(
        {
          title: str,
          parentId: str,
          contentMimeType: str,
          textContent: str,
          base64Content: str,
          disableConversionToGoogleType: bool,
        },
        ["title"],
      ),
      annotations: WRITE,
    },
    {
      name: "copy_file",
      description: "Copy a file.",
      inputSchema: obj({ fileId: str, title: str, parentId: str }, ["fileId"]),
      annotations: WRITE,
    },
  ];
}

export const DRIVE_TOOL_NAMES = driveToolList().map((t) => t.name);

function toFile(f: FakeDriveFile) {
  return {
    id: f.id,
    title: f.title,
    ...(f.parentId ? { parentId: f.parentId } : {}),
    mimeType: f.mimeType,
    ...(f.text !== undefined
      ? { fileSize: String(f.fileSize ?? Buffer.byteLength(f.text)) }
      : {}),
    viewUrl: `https://drive.google.com/file/d/${f.id}/view`,
    createdTime: T0,
    modifiedTime: f.modifiedTime,
    // Google's get_file_metadata still returns a trashed file, flagged (006 live check L6).
    ...(f.trashed ? { trashed: true } : {}),
  };
}

const ok = (data: unknown) => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
  structuredContent: data,
});
const toolError = (text: string) => ({
  content: [{ type: "text", text }],
  isError: true,
});

/** One parsed query clause: `title contains '…'`, `parentId = '…'`, `mimeType = '…'`. */
function matches(f: FakeDriveFile, query: string): boolean {
  const clauses = query.split(/\s+and\s+/i).filter(Boolean);
  return clauses.every((clause) => {
    const m = /^\s*(\w+)\s*(=|!=|contains)\s*'((?:\\.|[^'\\])*)'\s*$/.exec(
      clause,
    );
    if (!m) return false;
    const [, field, op, raw] = m;
    const value = raw.replace(/\\(.)/g, "$1");
    const actual =
      field === "title"
        ? f.title
        : field === "parentId"
          ? (f.parentId ?? "")
          : field === "mimeType"
            ? f.mimeType
            : undefined;
    if (actual === undefined) return false;
    if (op === "contains")
      return actual.toLowerCase().includes(value.toLowerCase());
    return op === "=" ? actual === value : actual !== value;
  });
}

function page<T>(items: T[], args: Record<string, unknown>, size = 25) {
  const pageSize = Math.max(1, Number(args.pageSize ?? size));
  const start = Number(args.pageToken ?? 0) || 0;
  const slice = items.slice(start, start + pageSize);
  const next =
    start + pageSize < items.length ? String(start + pageSize) : undefined;
  return { files: slice, ...(next ? { nextPageToken: next } : {}) };
}

/** Handles a Drive `tools/call`; returns undefined for names it doesn't know. */
export function driveCall(
  state: FakeDriveState,
  name: string,
  args: Record<string, unknown>,
): unknown {
  if (!DRIVE_TOOL_NAMES.includes(name)) return undefined;
  if (state.fail === "rate_limited")
    return toolError("Rate limit exceeded (429). Try again later.");
  if (state.fail === "quota")
    return toolError("Quota exceeded for quota metric 'Queries'.");
  if (state.fail === "unavailable") return toolError("Backend error.");
  if (state.fail === "forbidden")
    return toolError("Request had insufficient permissions (403).");
  if (state.fail === "malformed")
    return ok({ files: "not a list", fileContent: 42, id: null });

  const visible = [...state.files.values()].filter(
    (f) => !f.trashed && !f.accessRemoved,
  );
  type Lookup = { error?: ReturnType<typeof toolError>; file?: FakeDriveFile };
  const lookup = (id: unknown): Lookup => {
    const f = state.files.get(String(id));
    if (!f) return { error: toolError(`File not found: ${String(id)}.`) };
    if (f.accessRemoved)
      return { error: toolError("The caller does not have permission.") };
    return { file: f };
  };

  switch (name) {
    case "search_files": {
      const query = String(args.query ?? "");
      return ok(
        page(visible.filter((f) => matches(f, query)).map(toFile), args),
      );
    }
    case "list_recent_files": {
      const sorted = [...visible].sort((a, b) =>
        b.modifiedTime.localeCompare(a.modifiedTime),
      );
      return ok(page(sorted.map(toFile), args, 10));
    }
    case "get_file_metadata": {
      const r = lookup(args.fileId);
      return r.error ?? ok(toFile(r.file!));
    }
    case "read_file_content": {
      const r = lookup(args.fileId);
      if (r.error) return r.error;
      if (state.fail === "text_unsupported" || r.file!.text === undefined)
        return ok({ textFormattingNotSupported: true });
      return ok({ fileContent: r.file!.text });
    }
    case "download_file_content": {
      const r = lookup(args.fileId);
      if (r.error) return r.error;
      return ok({
        id: r.file!.id,
        title: r.file!.title,
        mimeType: r.file!.mimeType,
        content: Buffer.from(r.file!.text ?? "").toString("base64"),
      });
    }
    case "get_file_permissions": {
      const r = lookup(args.fileId);
      return (
        r.error ??
        ok({ permissions: [{ role: "owner", type: "user", view: "owner" }] })
      );
    }
    case "create_file":
    case "copy_file": {
      const source: Lookup = name === "copy_file" ? lookup(args.fileId) : {};
      if (source.error) return source.error;
      const id = `created${String(state.nextId++).padStart(10, "0")}`;
      const contentType = String(args.contentMimeType ?? "");
      const convert = args.disableConversionToGoogleType !== true;
      const mimeType =
        name === "copy_file"
          ? source.file!.mimeType
          : convert && /^text\/(plain|markdown)$/.test(contentType)
            ? GOOGLE_DOC
            : convert && contentType === "text/csv"
              ? GOOGLE_SHEET
              : contentType || GOOGLE_DOC;
      const file: FakeDriveFile = {
        id,
        title: String(
          args.title ??
            (source.file ? `Copy of ${source.file.title}` : "Untitled"),
        ),
        mimeType,
        parentId: String(args.parentId ?? source.file?.parentId ?? "root"),
        modifiedTime: new Date().toISOString(),
        text:
          name === "copy_file"
            ? source.file!.text
            : typeof args.textContent === "string"
              ? args.textContent
              : typeof args.base64Content === "string"
                ? Buffer.from(args.base64Content, "base64").toString()
                : "",
      };
      state.files.set(id, file);
      state.created.push(file);
      return ok(toFile(file));
    }
  }
  return undefined;
}

import "server-only";
import type { MCPClient } from "@ai-sdk/mcp";
import { z } from "zod";
import type { Db } from "../db/client";
import { logWarn } from "../log";
import { callToolWithTimeout } from "../mcp/client";
import { fingerprintDefinition, type ToolDefinition } from "../mcp/fingerprint";
import { openSourceClient, sourceSignInError } from "../mcp/oauth/sign-in";
import { consumeRateLimit } from "../rate-limit";
import {
  getToolSource,
  listToolsForSource,
  syncTools,
  type ToolRow,
  type ToolSourceRow,
} from "../repos/tools";

/**
 * Model-free calls to the owner's Google Drive tool source (006 research R1,
 * contracts/drive-tools.md). The model never chooses what is read or created: these
 * calls run on the server, for an action the owner took or a check they turned on.
 *
 * Every call checks its tool row (present, not drifted, not off) and its live definition
 * before sending, charges `tool_execution`, and validates the result. Errors are mapped
 * to a small set of codes; no Drive response body, token or credential is ever logged
 * or returned.
 */
export type DriveErrorCode =
  | "invalid_input"
  | "drive_tool_missing"
  | "drive_tool_off"
  | "drive_tool_drifted"
  | "sign_in_needed"
  | "rate_limited"
  | "drive_limit"
  | "file_gone"
  | "drive_unexpected_response"
  | "drive_unavailable";

const MESSAGES: Record<DriveErrorCode, string> = {
  invalid_input: "That Drive item id isn't valid.",
  drive_tool_missing: "Google Drive isn't connected for this persona.",
  drive_tool_off: "A Google Drive tool this needs is turned off.",
  drive_tool_drifted:
    "Google Drive's tools changed. Review the change in the Tools tab.",
  sign_in_needed: "Google Drive needs you to sign in again.",
  rate_limited: "You've hit the limit for tool calls. Try again later.",
  drive_limit:
    "Google Drive's rate limit or quota was reached. Try again later.",
  file_gone: "The file was deleted or is no longer shared with you.",
  drive_unexpected_response: "Google Drive returned something unexpected.",
  drive_unavailable: "Google Drive didn't answer. Try again later.",
};

const LISTING_REFUSED =
  "Google Drive refused to list files. Check that this Google account can use Drive's MCP server, then sign in again.";

export class DriveError extends Error {
  constructor(
    readonly code: DriveErrorCode,
    message: string = MESSAGES[code],
  ) {
    super(message);
    this.name = "DriveError";
  }
}

/** Google's `File`, with only the fields 006 uses. */
const fileSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  mimeType: z.string(),
  parentId: z.string().optional(),
  fileSize: z.union([z.string(), z.number()]).optional(),
  viewUrl: z.string().optional(),
  modifiedTime: z.string(),
  // get_file_metadata still returns a trashed file, flagged (006 live check L6).
  trashed: z.boolean().optional(),
});
const pageSchema = z.object({
  files: z.array(fileSchema),
  nextPageToken: z.string().optional(),
});
const contentSchema = z.object({
  fileContent: z.string().optional(),
  textFormattingNotSupported: z.boolean().optional(),
});

export type DriveFile = {
  id: string;
  title: string;
  mimeType: string;
  parentId?: string;
  sizeBytes?: number;
  viewUrl?: string;
  modifiedTime: string;
  trashed?: boolean;
};
export type DrivePage = { files: DriveFile[]; nextPageToken?: string };

function toDriveFile(f: z.infer<typeof fileSchema>): DriveFile {
  const size = f.fileSize === undefined ? undefined : Number(f.fileSize);
  return {
    id: f.id,
    title: f.title,
    mimeType: f.mimeType,
    ...(f.parentId ? { parentId: f.parentId } : {}),
    ...(size !== undefined && Number.isFinite(size) ? { sizeBytes: size } : {}),
    // Only https links are kept; anything else would not be a Drive link.
    ...(f.viewUrl?.startsWith("https://") ? { viewUrl: f.viewUrl } : {}),
    modifiedTime: f.modifiedTime,
    ...(f.trashed ? { trashed: true } : {}),
  };
}

/** Drive ids: letters, digits, `_` and `-` (contracts/drive-tools.md). */
const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;

function checkId(id: string, allowRoot = false): string {
  if (allowRoot && id === "root") return id;
  if (!DRIVE_ID.test(id)) throw new DriveError("invalid_input");
  return id;
}

/** Escapes a value for Drive's query language: `\` and `'` get a backslash. */
export function escapeDriveQuery(value: string): string {
  return value.replace(/[\\']/g, (c) => `\\${c}`);
}

const PICKER_PAGE = 25;
const FOLDER_PAGE = 100;

export type CreateFileInput = {
  title: string;
  parentId?: string | null;
  contentMimeType: string;
  textContent: string;
  disableConversionToGoogleType?: boolean;
};

export type DriveSession = {
  readonly toolSource: ToolSourceRow;
  listRecent(pageToken?: string): Promise<DrivePage>;
  searchByTitle(text: string, pageToken?: string): Promise<DrivePage>;
  listChildren(folderId: string, pageToken?: string): Promise<DrivePage>;
  /** Every child of a folder, following pages (direct children only). */
  listAllChildren(folderId: string, pageSize?: number): Promise<DriveFile[]>;
  listFolders(parentId: string, pageToken?: string): Promise<DrivePage>;
  getMetadata(fileId: string): Promise<DriveFile>;
  readContent(
    fileId: string,
  ): Promise<{ text: string } | { unsupported: true }>;
  createFile(input: CreateFileInput): Promise<DriveFile>;
};

type CallResult = {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
};

function payloadOf(result: CallResult): unknown {
  if (result.structuredContent !== undefined) return result.structuredContent;
  const text = (result.content ?? []).find((c) => c.type === "text")?.text;
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toolErrorCode(result: CallResult): DriveErrorCode {
  const text = (result.content ?? [])
    .map((c) => c.text ?? "")
    .join(" ")
    .toLowerCase();
  if (/\b429\b|rate.?limit|quota/.test(text)) return "drive_limit";
  if (/not found|\b404\b|permission|\b403\b|access denied/.test(text))
    return "file_gone";
  return "drive_unavailable";
}

async function transportErrorCode(
  db: Db,
  ownerId: string,
  source: ToolSourceRow,
  e: unknown,
): Promise<DriveErrorCode> {
  if (await sourceSignInError(db, ownerId, source, e)) return "sign_in_needed";
  const status = (e as { statusCode?: number })?.statusCode;
  if (status === 401 || status === 403) return "sign_in_needed";
  if (status === 429) return "drive_limit";
  const msg = e instanceof Error ? e.message : String(e);
  if (/\b401\b|unauthori[sz]ed/i.test(msg)) return "sign_in_needed";
  if (/\b429\b/.test(msg)) return "drive_limit";
  return "drive_unavailable";
}

/**
 * Opens one client for the persona's Drive tool source, runs `fn` with a session, and
 * always closes the client. Live tool definitions are listed once per session and
 * compared with the stored fingerprints, so a changed tool is never called silently.
 */
export async function withDriveSession<T>(
  db: Db,
  ownerId: string,
  toolSourceId: string,
  fn: (session: DriveSession) => Promise<T>,
  opts: { open?: (source: ToolSourceRow) => Promise<MCPClient> } = {},
): Promise<T> {
  const source = await getToolSource(db, ownerId, toolSourceId);
  if (!source) throw new DriveError("drive_tool_missing");
  if (!source.enabled) throw new DriveError("drive_tool_off");
  const rows = new Map<string, ToolRow>(
    (await listToolsForSource(db, ownerId, source.id)).map((t) => [t.name, t]),
  );

  let client: MCPClient;
  try {
    client = opts.open
      ? await opts.open(source)
      : await openSourceClient(db, ownerId, source);
  } catch (e) {
    throw new DriveError(await transportErrorCode(db, ownerId, source, e));
  }

  let defs: Map<string, ToolDefinition> | null = null;
  const liveDefinitions = async () => {
    if (defs) return defs;
    try {
      const { tools } = await client.listTools();
      defs = new Map(
        (tools as ToolDefinition[]).map((d) => [d.name, d] as const),
      );
      return defs;
    } catch (e) {
      throw new DriveError(await transportErrorCode(db, ownerId, source, e));
    }
  };

  async function call(name: string, args: Record<string, unknown>) {
    const row = rows.get(name);
    if (!row) throw new DriveError("drive_tool_missing");
    if (row.drifted) throw new DriveError("drive_tool_drifted");
    if (row.permission === "off") throw new DriveError("drive_tool_off");
    const live = (await liveDefinitions()).get(name);
    if (!live || fingerprintDefinition(live) !== row.fingerprint) {
      // Record the drift so the owner sees it in the Tools tab (as the chat path does).
      await syncTools(db, ownerId, source.id, [
        ...(await liveDefinitions()).values(),
      ]);
      throw new DriveError("drive_tool_drifted");
    }
    const limited = await consumeRateLimit(db, ownerId, "tool_execution");
    if (!limited.ok) throw new DriveError("rate_limited");
    let result: CallResult;
    try {
      result = (await callToolWithTimeout(client, name, args)) as CallResult;
    } catch (e) {
      throw new DriveError(await transportErrorCode(db, ownerId, source, e));
    }
    if (result.isError) throw new DriveError(toolErrorCode(result));
    return payloadOf(result);
  }

  function parse<S extends z.ZodTypeAny>(
    schema: S,
    payload: unknown,
    tool: string,
  ): z.infer<S> {
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      // The shape only: never the body (it may hold file text).
      logWarn("drive.client", "Unexpected Drive response", {
        tool,
        issues: parsed.error.issues.length,
      });
      throw new DriveError("drive_unexpected_response");
    }
    return parsed.data;
  }

  const listing = async (
    tool: string,
    args: Record<string, unknown>,
  ): Promise<DrivePage> => {
    let payload: unknown;
    try {
      payload = await call(tool, args);
    } catch (e) {
      // A listing names no file, so "deleted or unshared" would mislead (live check L2).
      // The code stays the same, so a check still treats it as removing nothing.
      if (e instanceof DriveError && e.code === "file_gone")
        throw new DriveError("file_gone", LISTING_REFUSED);
      throw e;
    }
    const page = parse(pageSchema, payload, tool);
    return {
      files: page.files.map(toDriveFile),
      ...(page.nextPageToken ? { nextPageToken: page.nextPageToken } : {}),
    };
  };
  const paging = (pageToken?: string) => (pageToken ? { pageToken } : {});

  const session: DriveSession = {
    toolSource: source,
    listRecent: (pageToken) =>
      listing("list_recent_files", {
        orderBy: "lastModified",
        pageSize: PICKER_PAGE,
        excludeContentSnippets: true,
        ...paging(pageToken),
      }),
    searchByTitle: (text, pageToken) =>
      listing("search_files", {
        query: `title contains '${escapeDriveQuery(text)}'`,
        pageSize: PICKER_PAGE,
        excludeContentSnippets: true,
        ...paging(pageToken),
      }),
    listChildren: (folderId, pageToken) =>
      listing("search_files", {
        query: `parentId = '${checkId(folderId, true)}'`,
        pageSize: FOLDER_PAGE,
        excludeContentSnippets: true,
        ...paging(pageToken),
      }),
    async listAllChildren(folderId, pageSize = FOLDER_PAGE) {
      const query = `parentId = '${checkId(folderId, true)}'`;
      const out: DriveFile[] = [];
      let pageToken: string | undefined;
      // A hard stop on pages, so a misbehaving server can't loop forever.
      for (let i = 0; i < 100; i++) {
        const page = await listing("search_files", {
          query,
          pageSize,
          excludeContentSnippets: true,
          ...paging(pageToken),
        });
        out.push(...page.files);
        if (!page.nextPageToken) return out;
        pageToken = page.nextPageToken;
      }
      throw new DriveError("drive_unexpected_response");
    },
    listFolders: (parentId, pageToken) =>
      listing("search_files", {
        query: `mimeType = 'application/vnd.google-apps.folder' and parentId = '${checkId(parentId, true)}'`,
        pageSize: PICKER_PAGE,
        excludeContentSnippets: true,
        ...paging(pageToken),
      }),
    async getMetadata(fileId) {
      const payload = await call("get_file_metadata", {
        fileId: checkId(fileId),
        excludeContentSnippets: true,
      });
      return toDriveFile(parse(fileSchema, payload, "get_file_metadata"));
    },
    async readContent(fileId) {
      const payload = await call("read_file_content", {
        fileId: checkId(fileId),
        includeComments: false,
      });
      const content = parse(contentSchema, payload, "read_file_content");
      if (content.textFormattingNotSupported || !content.fileContent?.trim())
        return { unsupported: true };
      return { text: content.fileContent };
    },
    async createFile(input) {
      const args: Record<string, unknown> = {
        title: input.title,
        ...(input.parentId ? { parentId: checkId(input.parentId, true) } : {}),
        contentMimeType: input.contentMimeType,
        textContent: input.textContent,
        ...(input.disableConversionToGoogleType
          ? { disableConversionToGoogleType: true }
          : {}),
      };
      return toDriveFile(
        parse(fileSchema, await call("create_file", args), "create_file"),
      );
    },
  };

  try {
    return await fn(session);
  } finally {
    await client.close().catch(() => {});
  }
}

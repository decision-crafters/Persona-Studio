"use client";
import { useCallback, useEffect, useId, useState } from "react";
import { AlertTriangle, Plug, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  acceptToolDrift,
  addToolSource,
  listToolSources,
  removeToolSource,
  setToolPermission,
  testToolSource,
  toolSourceNotices,
} from "@/lib/server/actions/tools";
import type { ToolSourceWithTools } from "@/lib/server/tool-service";

/**
 * G7 (T082): live MCP tool sources for a saved persona, with the R3 rules
 * (spec clarification 2026-11-03):
 * - every call a tool makes waits for the owner's approval in chat;
 * - only read tools can be enabled ("Needs approval" or "Off");
 * - write and unknown tools are shown but locked off until the security review.
 * The auth header value is sent once, stored encrypted on the server, and never shown.
 */
type Source = ToolSourceWithTools;
type ToolItem = Source["tools"][number];
type Result = { ok: true } | { ok: false; error: { message: string } };

const KIND_LABEL: Record<ToolItem["kind"], string> = {
  read: "Read",
  write: "Write",
  unknown: "Unknown · treated as write",
};

function statusText(s: Source): string {
  switch (s.status) {
    case "connected":
      return "Connected";
    case "drifted":
      return "A tool changed · review it";
    case "error":
      return `Can't connect · ${s.lastError ?? "unknown error"}`;
    default:
      return "Not tested yet";
  }
}

export function ToolsPanel({ personaId }: { personaId: string }) {
  const formId = useId();
  const [sources, setSources] = useState<Source[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [loopbackOptIn, setLoopbackOptIn] = useState(false);
  const [removing, setRemoving] = useState<Source | null>(null);
  const [form, setForm] = useState({
    name: "",
    url: "",
    transport: "http" as "http" | "sse",
    headerName: "Authorization",
    headerValue: "",
  });

  const reload = useCallback(async () => {
    const r = await listToolSources({ personaId });
    if (r.ok) setSources(r.data);
    else setError(r.error.message);
    setLoaded(true);
  }, [personaId]);
  useEffect(() => {
    let live = true;
    toolSourceNotices().then((r) => {
      if (live && r.ok) setLoopbackOptIn(r.data.loopbackOptIn);
    });
    listToolSources({ personaId }).then((r) => {
      if (!live) return;
      if (r.ok) setSources(r.data);
      else setError(r.error.message);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [personaId]);

  async function run(key: string, fn: () => Promise<Result>, done?: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.error.message);
      else if (done) setNotice(done);
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function add() {
    const withHeader = form.headerValue.length > 0;
    await run(
      "add",
      async () => {
        const r = await addToolSource({
          personaId,
          name: form.name.trim(),
          url: form.url.trim(),
          transport: form.transport,
          ...(withHeader
            ? {
                authHeaderName: form.headerName.trim(),
                authHeaderValue: form.headerValue,
              }
            : {}),
        });
        // The secret leaves the browser's state as soon as it is sent.
        setForm((f) => ({ ...f, headerValue: "" }));
        if (!r.ok) return r;
        setAdding(false);
        setForm({
          name: "",
          url: "",
          transport: "http",
          headerName: "Authorization",
          headerValue: "",
        });
        const t = await testToolSource({ id: r.data.id });
        if (t.ok && t.data.status === "error")
          return {
            ok: false,
            error: { message: t.data.error ?? "Can't connect" },
          };
        return t;
      },
      "Server added. Its tools are off until you enable them.",
    );
  }

  return (
    <div className="editor-surface">
      <Plug size={28} />
      <h3>Useful tools. Thoughtful permissions.</h3>
      <p>
        Connect an MCP server to let this persona look things up. Every tool
        call waits for your approval in the chat. Write tools stay off until the
        security review is done.
      </p>

      {!adding ? (
        <Button type="button" variant="outline" onClick={() => setAdding(true)}>
          <Plus />
          Add server
        </Button>
      ) : (
        // Not a <form>: the persona editor already wraps every tab in one, and
        // nested forms are dropped by the browser.
        <div role="group" aria-label="Add an MCP server">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${formId}-name`}>Name</FieldLabel>
              <Input
                id={`${formId}-name`}
                required
                maxLength={60}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Notes"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-url`}>Server URL</FieldLabel>
              <Input
                id={`${formId}-url`}
                required
                type="url"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://example.com/mcp"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-transport`}>Transport</FieldLabel>
              <select
                id={`${formId}-transport`}
                value={form.transport}
                onChange={(e) =>
                  setForm({
                    ...form,
                    transport: e.target.value === "sse" ? "sse" : "http",
                  })
                }
              >
                <option value="http">Streamable HTTP</option>
                <option value="sse">Server-sent events (older servers)</option>
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-header`}>
                Auth header name (optional)
              </FieldLabel>
              <Input
                id={`${formId}-header`}
                value={form.headerName}
                onChange={(e) =>
                  setForm({ ...form, headerName: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-value`}>
                Auth header value (optional)
              </FieldLabel>
              <Input
                id={`${formId}-value`}
                type="password"
                autoComplete="off"
                value={form.headerValue}
                onChange={(e) =>
                  setForm({ ...form, headerValue: e.target.value })
                }
                placeholder="Bearer …"
                aria-describedby={`${formId}-value-hint`}
              />
              <small id={`${formId}-value-hint`}>
                Stored encrypted on the server and never shown again.
              </small>
            </Field>
          </FieldGroup>
          <div className="flex gap-2">
            <Button
              type="button"
              disabled={busy === "add" || !form.name.trim() || !form.url.trim()}
              onClick={() => void add()}
            >
              {busy === "add" ? "Connecting…" : "Add and test"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAdding(false);
                setForm((f) => ({ ...f, headerValue: "" }));
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {loopbackOptIn && (
        <p role="note" data-testid="loopback-notice">
          <AlertTriangle aria-hidden /> Loopback tool sources are allowed on
          this server (ALLOW_LOOPBACK_TOOL_SOURCES=1). That setting is for tests
          only; remove it on a real deployment.
        </p>
      )}

      {sources.map((source) => (
        <section key={source.id} aria-label={`Tool source ${source.name}`}>
          <h3>
            {source.name}{" "}
            <Badge
              variant={source.status === "connected" ? "outline" : "secondary"}
            >
              {source.status === "error" ? "Error" : statusText(source)}
            </Badge>
          </h3>
          <p className="break-all">
            {source.url}
            {source.hasAuthHeader && (
              <small> · {source.authHeaderName ?? "Auth"}: ••••••••</small>
            )}
          </p>
          {source.status === "error" && (
            <p role="alert" className="text-destructive">
              <AlertTriangle size={14} /> {statusText(source)}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() =>
                void run(
                  `test-${source.id}`,
                  () => testToolSource({ id: source.id }),
                  "Connection checked.",
                )
              }
            >
              <RefreshCw />
              {busy === `test-${source.id}` ? "Testing…" : "Test connection"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Remove ${source.name}`}
              disabled={busy !== null}
              onClick={() => setRemoving(source)}
            >
              <Trash2 />
              Remove
            </Button>
          </div>
          {source.tools.map((tool) => {
            // The server says which permissions the policy allows (R11: write and unknown
            // tools can be enabled at needs-approval after the 009 review passed).
            const locked = !tool.allowedPermissions.includes("approval");
            const isWrite = tool.kind !== "read";
            return (
              <div className="tool-setting" key={tool.id}>
                <span>
                  {tool.name}{" "}
                  <Badge variant={locked ? "secondary" : "outline"}>
                    {KIND_LABEL[tool.kind]}
                  </Badge>
                  <small>{tool.description}</small>
                  {tool.drifted && (
                    <small role="alert">
                      This tool&rsquo;s definition changed since you reviewed
                      it, so it is paused.{" "}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() =>
                          void run(
                            `drift-${tool.id}`,
                            () => acceptToolDrift({ toolId: tool.id }),
                            "Change accepted. The tool stays as you set it.",
                          )
                        }
                      >
                        Accept the change
                      </Button>
                    </small>
                  )}
                  {locked ? (
                    <small>
                      Write tools stay off until the security review.
                    </small>
                  ) : isWrite ? (
                    <small>
                      Can change data in {source.name}. Every call shows you the
                      full request and runs once, only if you approve.
                    </small>
                  ) : null}
                </span>
                <select
                  aria-label={`${source.name} · ${tool.name} permission`}
                  value={
                    tool.permission === "auto" ? "approval" : tool.permission
                  }
                  disabled={locked || tool.drifted || busy !== null}
                  onChange={(e) => {
                    const permission =
                      e.target.value === "approval" ? "approval" : "off";
                    void run(`perm-${tool.id}`, () =>
                      setToolPermission({ toolId: tool.id, permission }),
                    );
                  }}
                >
                  {!locked && <option value="approval">Needs approval</option>}
                  <option value="off">Off</option>
                </select>
              </div>
            );
          })}
          {source.status !== "error" && !source.tools.length && (
            <p>Test the connection to see this server&rsquo;s tools.</p>
          )}
        </section>
      ))}
      {loaded && !sources.length && !adding && <p>No tool sources yet.</p>}

      <Dialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <DialogContent>
          <DialogTitle>Remove {removing?.name}?</DialogTitle>
          <DialogDescription>
            The persona loses these tools and the stored credential is deleted.
            Past tool results in conversations stay.
          </DialogDescription>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                const s = removing;
                setRemoving(null);
                if (s)
                  void run(
                    `remove-${s.id}`,
                    () => removeToolSource({ id: s.id }),
                    `${s.name} removed.`,
                  );
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";
import { useCallback, useEffect, useId, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  KeyRound,
  LogIn,
  LogOut,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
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
  oauthSignOutImpact,
  removeToolSource,
  saveOAuthClient,
  setToolPermission,
  setToolSourceAuthMethod,
  signOutOAuth,
  startOAuthSignIn,
  testToolSource,
  toolSourceNotices,
} from "@/lib/server/actions/tools";
import type { StartResult } from "@/lib/server/mcp/oauth/sign-in";
import type { ToolSourceWithTools } from "@/lib/server/tool-service";
import { toolDisplayName } from "@/lib/tool-name";
import { shortToolDescription } from "@/lib/tool-short-description";
import {
  KIND_CAN_CHANGE_DATA,
  KIND_READ,
  PERMISSION_ASKS_FIRST,
  PERMISSION_OFF,
  PERMISSION_PAUSED,
  toolKindWord,
} from "@/lib/tool-permission-words";

/**
 * G7 (T082): live MCP tool sources for a saved persona, with the R3 rules
 * (spec clarification 2026-11-03):
 * - every call a tool makes waits for the owner's approval in chat;
 * - only read tools can be enabled ("Needs approval" or "Off");
 * - write and unknown tools are shown but locked off until the security review.
 * The auth header value is sent once, stored encrypted on the server, and never shown.
 *
 * 010: a source signs in with a header token or an OAuth sign-in, never both. OAuth
 * tokens stay on the server; the browser only ever sees the provider, status, granted
 * scopes and which personas share the sign-in. When a server offers more than one scope,
 * the owner chooses which to request, starting from the narrowest (006 live check, L1).
 */
type Source = ToolSourceWithTools;
type ToolItem = Source["tools"][number];
type Result = { ok: true } | { ok: false; error: { message: string } };

const KIND_LABEL: Record<ToolItem["kind"], string> = {
  read: KIND_READ,
  write: KIND_CAN_CHANGE_DATA,
  unknown: toolKindWord("unknown"),
};

/** Fixed text for the callback's `?oauth=` outcome (contracts/oauth-flow.md). */
const OAUTH_OUTCOME: Record<string, string> = {
  connected: "Signed in. This server's tools are off until you enable them.",
  denied: "The sign-in was cancelled at the provider. Nothing was saved.",
  stale:
    "That sign-in expired or was already used. Start it again from this page.",
  refused: "The sign-in came back from an unexpected server and was refused.",
  failed: "The sign-in didn't complete. Nothing was saved. Try again.",
};

const REVOKED: Record<string, string> = {
  yes: "Its sign-in was revoked at the provider.",
  not_offered:
    "The provider doesn't offer revocation; tokens were deleted here. Revoke access at the provider if you want it removed there too.",
  failed:
    "Tokens were deleted here, but the provider didn't confirm revocation. Revoke access at the provider if you want it removed there too.",
};

const SIGNED_OUT: Record<string, (provider: string) => string> = {
  yes: (p) => `Signed out. Access was revoked at ${p}.`,
  not_offered: (p) =>
    `Signed out and tokens deleted here. ${p} doesn't offer revocation, so revoke access there if you want it removed too.`,
  failed: (p) =>
    `Signed out and tokens deleted here, but ${p} didn't confirm revocation. Revoke access there if you want it removed too.`,
};

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

function statusText(s: Source): string {
  if (s.authMethod === "oauth") {
    if (s.oauth?.status === "connected" && s.status !== "error")
      return s.status === "drifted"
        ? "A tool changed · review it"
        : "Connected";
    if (s.oauth?.status === "reconnect_needed") return "Reconnect needed";
    return "Not connected · sign in";
  }
  switch (s.status) {
    case "needs_sign_in":
      return "Sign-in needed";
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
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // The OAuth callback's outcome is announced once, from the URL it returned to.
  const outcome = search.get("oauth");
  const outcomeText = outcome ? (OAUTH_OUTCOME[outcome] ?? null) : null;
  const [error, setError] = useState<string | null>(
    outcome !== "connected" ? outcomeText : null,
  );
  const [notice, setNotice] = useState<string | null>(
    outcome === "connected" ? outcomeText : null,
  );
  const [adding, setAdding] = useState(false);
  const [loopbackOptIn, setLoopbackOptIn] = useState(false);
  const [removing, setRemoving] = useState<Source | null>(null);
  const [clientForm, setClientForm] = useState<{
    sourceId: string;
    provider: string;
    redirectUri: string;
    clientId: string;
    clientSecret: string;
    scopes?: string[];
  } | null>(null);
  const [scopeForm, setScopeForm] = useState<{
    sourceId: string;
    advertised: string[];
    chosen: string[];
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [signingOut, setSigningOut] = useState<{
    connectionId: string;
    provider: string;
    personas: { id: string; name: string }[];
  } | null>(null);
  const [switching, setSwitching] = useState<{
    id: string;
    name: string;
    value: string;
  } | null>(null);
  // Then drop it from the URL, so a reload doesn't announce it again.
  useEffect(() => {
    if (!outcome) return;
    const next = new URLSearchParams(search.toString());
    next.delete("oauth");
    next.delete("source");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [outcome, pathname, router, search]);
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
    } catch {
      // A thrown Server Action would otherwise fail silently.
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  /** What a started sign-in does next: leave for the provider, or ask the owner. */
  function afterStart(
    sourceId: string,
    data: StartResult,
    scopes?: string[],
  ): Result {
    if (data.kind === "redirect") {
      // Top-level navigation to the provider's consent page.
      window.location.assign(data.url);
      return { ok: true };
    }
    if (data.kind === "connected") {
      setNotice(
        "Connected with your existing sign-in. Its tools are off until you enable them.",
      );
      return { ok: true };
    }
    if (data.kind === "choose_scopes") {
      setScopeForm({
        sourceId,
        advertised: data.advertised,
        chosen: data.suggested,
      });
      return { ok: true };
    }
    setClientForm({
      sourceId,
      provider: data.provider,
      redirectUri: data.redirectUri,
      clientId: "",
      clientSecret: "",
      ...(scopes ? { scopes } : {}),
    });
    return { ok: true };
  }

  async function add() {
    const withHeader = form.headerValue.length > 0;
    await run("add", async () => {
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
      if (t.ok && t.data.status === "needs_sign_in") {
        setNotice(
          `${hostOf(form.url)} needs you to sign in. Use "Sign in" below.`,
        );
        return { ok: true };
      }
      if (t.ok && t.data.status === "error")
        return {
          ok: false,
          error: { message: t.data.error ?? "Can't connect" },
        };
      if (t.ok)
        setNotice("Server added. Its tools are off until you enable them.");
      return t;
    });
  }

  return (
    <div className="editor-surface">
      <Plug size={28} />
      <h3>Useful tools. Thoughtful permissions.</h3>
      <p>
        Connect a tool server so this persona can look things up. Every tool
        call waits for your approval in the chat. A tool that can change data
        can be turned on, and it still asks first.
      </p>

      {!adding ? (
        <Button type="button" variant="outline" onClick={() => setAdding(true)}>
          <Plus />
          Add a tool server
        </Button>
      ) : (
        // Not a <form>: the persona editor already wraps every tab in one, and
        // nested forms are dropped by the browser.
        <div role="group" aria-label="Add a tool server">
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
          {source.tools.length > 0 && (
            <p className="tool-server-count">
              {
                source.tools.filter((t) => t.permission !== "off" && !t.drifted)
                  .length
              }{" "}
              of {source.tools.length} tools on
            </p>
          )}
          <p className="break-all">
            {source.url}
            {source.hasAuthHeader && (
              <small> · {source.authHeaderName ?? "Auth"}: ••••••••</small>
            )}
          </p>
          {source.authMethod === "oauth" && source.oauth && (
            <p data-testid="oauth-status">
              <KeyRound size={14} aria-hidden /> Signed in with{" "}
              {source.oauth.provider}
              {source.oauth.scopes.length > 0 && (
                <small> · Access: {source.oauth.scopes.join(", ")}</small>
              )}
              {source.oauth.personas.length > 1 && (
                <small>
                  {" "}
                  · Shared with:{" "}
                  {source.oauth.personas.map((p) => p.name).join(", ")}
                </small>
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={`${formId}-auth-${source.id}`}>
              How this server signs in
            </label>
            <p className="tool-signin-help">
              Choose no sign-in, a header token, or a sign-in at the provider.
            </p>
            <select
              id={`${formId}-auth-${source.id}`}
              value={switching?.id === source.id ? "header" : source.authMethod}
              disabled={busy !== null}
              onChange={(e) => {
                const method = e.target.value;
                if (method === "header") {
                  setSwitching({
                    id: source.id,
                    name: source.authHeaderName ?? "Authorization",
                    value: "",
                  });
                  return;
                }
                setSwitching(null);
                if (method === "oauth" || method === "none")
                  void run(
                    `auth-${source.id}`,
                    () =>
                      setToolSourceAuthMethod({
                        toolSourceId: source.id,
                        method,
                      }),
                    method === "oauth"
                      ? "Switched to OAuth sign-in. The old credential was deleted."
                      : "Sign-in removed. The old credential was deleted.",
                  );
              }}
            >
              <option value="none">Nothing</option>
              <option value="header">A header token</option>
              <option value="oauth">OAuth sign-in</option>
            </select>
            {(source.status === "needs_sign_in" ||
              (source.authMethod === "oauth" &&
                source.oauth?.status !== "connected")) && (
              <Button
                type="button"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run(`signin-${source.id}`, async () => {
                    setScopeForm(null);
                    setClientForm(null);
                    const r = await startOAuthSignIn({
                      toolSourceId: source.id,
                    });
                    return r.ok ? afterStart(source.id, r.data) : r;
                  })
                }
              >
                <LogIn />
                {busy === `signin-${source.id}`
                  ? "Opening sign-in…"
                  : source.oauth?.status === "reconnect_needed"
                    ? "Sign in again"
                    : `Sign in with ${source.oauth?.provider ?? hostOf(source.url)}`}
              </Button>
            )}
            {source.authMethod === "oauth" &&
              source.oauth?.status === "connected" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Sign out of ${source.oauth.provider} for ${source.name}`}
                  disabled={busy !== null}
                  onClick={() => {
                    const oauth = source.oauth!;
                    void run(`signout-${source.id}`, async () => {
                      const r = await oauthSignOutImpact({
                        connectionId: oauth.connectionId,
                      });
                      if (r.ok)
                        setSigningOut({
                          connectionId: oauth.connectionId,
                          provider: oauth.provider,
                          personas: r.data.personas,
                        });
                      return r;
                    });
                  }}
                >
                  <LogOut />
                  Sign out
                </Button>
              )}
          </div>
          {scopeForm?.sourceId === source.id && (
            <div role="group" aria-label={`Access for ${source.name}`}>
              <p>
                This server offers more than one kind of access. Choose only
                what this persona needs; the narrowest are ticked.
              </p>
              <ul>
                {scopeForm.advertised.map((scope, i) => (
                  <li key={scope} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id={`${formId}-scope-${source.id}-${i}`}
                      checked={scopeForm.chosen.includes(scope)}
                      onChange={(e) =>
                        setScopeForm({
                          ...scopeForm,
                          chosen: e.target.checked
                            ? scopeForm.advertised.filter(
                                (s) =>
                                  s === scope || scopeForm.chosen.includes(s),
                              )
                            : scopeForm.chosen.filter((s) => s !== scope),
                        })
                      }
                    />
                    <label htmlFor={`${formId}-scope-${source.id}-${i}`}>
                      <code>{scope}</code>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy !== null || scopeForm.chosen.length === 0}
                  onClick={() => {
                    const { sourceId, chosen } = scopeForm;
                    setScopeForm(null);
                    void run(`signin-${sourceId}`, async () => {
                      const r = await startOAuthSignIn({
                        toolSourceId: sourceId,
                        scopes: chosen,
                      });
                      return r.ok ? afterStart(sourceId, r.data, chosen) : r;
                    });
                  }}
                >
                  Continue to sign in
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setScopeForm(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {clientForm?.sourceId === source.id && (
            <div
              role="group"
              aria-label={`Registered app for ${clientForm.provider}`}
            >
              <p>
                {clientForm.provider} doesn&rsquo;t let apps register
                themselves. Register &ldquo;Persona Studio&rdquo; with the
                provider, using this exact callback address, then enter the
                client ID it gives you.
              </p>
              <p>
                <code data-testid="oauth-callback-address">
                  {clientForm.redirectUri}
                </code>{" "}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(clientForm.redirectUri)
                      .then(() => setCopied(true))
                      .catch(() => {});
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </Button>
              </p>
              <small>
                A preview deployment has a different address, so a registered
                app works reliably only on a stable URL.
              </small>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor={`${formId}-client-id-${source.id}`}>
                    Client ID
                  </FieldLabel>
                  <Input
                    id={`${formId}-client-id-${source.id}`}
                    maxLength={255}
                    autoComplete="off"
                    value={clientForm.clientId}
                    onChange={(e) =>
                      setClientForm({ ...clientForm, clientId: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${formId}-client-secret-${source.id}`}>
                    Client secret (if the provider gave you one)
                  </FieldLabel>
                  <Input
                    id={`${formId}-client-secret-${source.id}`}
                    type="password"
                    maxLength={1024}
                    autoComplete="off"
                    value={clientForm.clientSecret}
                    onChange={(e) =>
                      setClientForm({
                        ...clientForm,
                        clientSecret: e.target.value,
                      })
                    }
                  />
                  <small>
                    Stored encrypted on the server and never shown again.
                  </small>
                </Field>
              </FieldGroup>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy !== null || !clientForm.clientId.trim()}
                  onClick={() => {
                    const f = clientForm;
                    // The secret leaves the browser's state as soon as it is sent.
                    setClientForm(null);
                    setCopied(false);
                    void run(`client-${source.id}`, async () => {
                      const r = await saveOAuthClient({
                        toolSourceId: f.sourceId,
                        clientId: f.clientId.trim(),
                        ...(f.clientSecret
                          ? { clientSecret: f.clientSecret }
                          : {}),
                        ...(f.scopes ? { scopes: f.scopes } : {}),
                      });
                      if (r.ok && r.data.kind === "redirect") {
                        window.location.assign(r.data.url);
                        return { ok: true };
                      }
                      return r.ok
                        ? {
                            ok: false,
                            error: {
                              message:
                                "The provider didn't accept that client. Check the client ID and the callback address.",
                            },
                          }
                        : r;
                    });
                  }}
                >
                  Save and sign in
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setClientForm(null);
                    setCopied(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {switching?.id === source.id && (
            <div role="group" aria-label={`Header token for ${source.name}`}>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor={`${formId}-sw-name-${source.id}`}>
                    Header name
                  </FieldLabel>
                  <Input
                    id={`${formId}-sw-name-${source.id}`}
                    value={switching.name}
                    onChange={(e) =>
                      setSwitching({ ...switching, name: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${formId}-sw-value-${source.id}`}>
                    Header value
                  </FieldLabel>
                  <Input
                    id={`${formId}-sw-value-${source.id}`}
                    type="password"
                    autoComplete="off"
                    value={switching.value}
                    onChange={(e) =>
                      setSwitching({ ...switching, value: e.target.value })
                    }
                    placeholder="Bearer …"
                  />
                  <small>
                    Switching deletes the current sign-in for this source.
                  </small>
                </Field>
              </FieldGroup>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    busy !== null || !switching.name.trim() || !switching.value
                  }
                  onClick={() => {
                    const sw = switching;
                    setSwitching(null);
                    void run(
                      `auth-${source.id}`,
                      () =>
                        setToolSourceAuthMethod({
                          toolSourceId: source.id,
                          method: "header",
                          header: { name: sw.name.trim(), value: sw.value },
                        }),
                      "Switched to a header token. Test the connection.",
                    );
                  }}
                >
                  Save header token
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSwitching(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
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
          <SourceTools
            source={source}
            formId={formId}
            busy={busy}
            onPermission={(tool, permission) =>
              void run(
                `perm-${tool.id}`,
                () => setToolPermission({ toolId: tool.id, permission }),
                `${toolDisplayName(tool.name)} is now ${
                  permission === "off" ? PERMISSION_OFF : PERMISSION_ASKS_FIRST
                }. Saved.`,
              )
            }
            onAcceptDrift={(tool) =>
              void run(
                `drift-${tool.id}`,
                () => acceptToolDrift({ toolId: tool.id }),
                "Change accepted. The tool stays as you set it.",
              )
            }
          />
          {source.status !== "error" && !source.tools.length && (
            <p>Test the connection to see this server&rsquo;s tools.</p>
          )}
        </section>
      ))}
      {loaded && !sources.length && !adding && <p>No tool sources yet.</p>}

      <Dialog
        open={signingOut !== null}
        onOpenChange={(open) => !open && setSigningOut(null)}
      >
        <DialogContent>
          <DialogTitle>Sign out of {signingOut?.provider}?</DialogTitle>
          <DialogDescription>
            This disconnects the server for{" "}
            {signingOut?.personas.length === 1
              ? "this persona"
              : "every persona that shares the sign-in"}
            . The provider is asked to revoke access, and the tokens are deleted
            here either way.
          </DialogDescription>
          {signingOut && (
            <ul aria-label="Personas that will be disconnected">
              {signingOut.personas.map((p) => (
                <li key={p.id}>{p.name}</li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                const s = signingOut;
                setSigningOut(null);
                if (s)
                  void run(`signout-${s.connectionId}`, async () => {
                    const r = await signOutOAuth({
                      connectionId: s.connectionId,
                    });
                    if (r.ok) setNotice(SIGNED_OUT[r.data.revoked](s.provider));
                    return r;
                  });
              }}
            >
              Sign out
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <DialogContent>
          <DialogTitle>Remove {removing?.name}?</DialogTitle>
          <DialogDescription>
            The persona loses these tools and the stored credential is deleted.
            {removing?.oauth && removing.oauth.personas.length <= 1
              ? ` The sign-in at ${removing.oauth.provider} is revoked and deleted.`
              : removing?.oauth
                ? " Other personas keep using the shared sign-in."
                : ""}{" "}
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
                  void run(`remove-${s.id}`, async () => {
                    const r = await removeToolSource({ id: s.id });
                    if (r.ok)
                      setNotice(
                        `${s.name} removed.${r.data.revoked ? ` ${REVOKED[r.data.revoked]}` : ""}`,
                      );
                    return r;
                  });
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

function SourceTools({
  source,
  formId,
  busy,
  onPermission,
  onAcceptDrift,
}: {
  source: Source;
  formId: string;
  busy: string | null;
  onPermission: (tool: ToolItem, permission: "approval" | "off") => void;
  onAcceptDrift: (tool: ToolItem) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = source.tools.filter((tool) => {
    if (!needle) return true;
    const readable = toolDisplayName(tool.name).toLowerCase();
    return (
      readable.includes(needle) ||
      tool.name.toLowerCase().includes(needle) ||
      tool.description.toLowerCase().includes(needle)
    );
  });
  const read = visible.filter((t) => t.kind === "read");
  const change = visible.filter((t) => t.kind !== "read");
  return (
    <div className="tool-source-tools">
      {(source.tools.length > 5 || query) && (
        <label className="tool-search" htmlFor={`${formId}-find-${source.id}`}>
          Find a tool
          <input
            id={`${formId}-find-${source.id}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
        </label>
      )}
      {source.tools.length > 0 && visible.length === 0 && (
        <p role="status">No tools match that search.</p>
      )}
      <ToolGroup
        title={KIND_READ}
        tools={read}
        sourceName={source.name}
        busy={busy}
        onPermission={onPermission}
        onAcceptDrift={onAcceptDrift}
        open
      />
      <ToolGroup
        title={KIND_CAN_CHANGE_DATA}
        tools={change}
        sourceName={source.name}
        busy={busy}
        onPermission={onPermission}
        onAcceptDrift={onAcceptDrift}
        open
      />
    </div>
  );
}

function ToolGroup({
  title,
  tools,
  sourceName,
  busy,
  onPermission,
  onAcceptDrift,
  open = false,
}: {
  title: string;
  tools: ToolItem[];
  sourceName: string;
  busy: string | null;
  onPermission: (tool: ToolItem, permission: "approval" | "off") => void;
  onAcceptDrift: (tool: ToolItem) => void;
  open?: boolean;
}) {
  if (tools.length === 0) return null;
  return (
    <details className="tool-group" open={open}>
      <summary>
        {title} · {tools.length}
      </summary>
      {tools.map((tool) => (
        <ToolRow
          key={tool.id}
          tool={tool}
          sourceName={sourceName}
          busy={busy}
          onPermission={onPermission}
          onAcceptDrift={onAcceptDrift}
        />
      ))}
    </details>
  );
}

function ToolRow({
  tool,
  sourceName,
  busy,
  onPermission,
  onAcceptDrift,
}: {
  tool: ToolItem;
  sourceName: string;
  busy: string | null;
  onPermission: (tool: ToolItem, permission: "approval" | "off") => void;
  onAcceptDrift: (tool: ToolItem) => void;
}) {
  const locked = !tool.allowedPermissions.includes("approval");
  const on = tool.permission !== "off" && !tool.drifted;
  const desc = shortToolDescription(tool.description);
  const [more, setMore] = useState(false);
  const state = tool.drifted
    ? PERMISSION_PAUSED
    : on
      ? PERMISSION_ASKS_FIRST
      : PERMISSION_OFF;
  return (
    <div
      className={`tool-setting${on ? " tool-setting-on" : " tool-setting-off"}`}
    >
      <span>
        {toolDisplayName(tool.name)}{" "}
        <Badge variant={locked ? "secondary" : "outline"}>
          {KIND_LABEL[tool.kind]}
        </Badge>{" "}
        <Badge variant={on ? "outline" : "secondary"}>{state}</Badge>
        <small>{more ? tool.description : desc.short}</small>
        {desc.more && (
          <button
            type="button"
            className="tool-show-more"
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
          >
            {more ? "Show less" : "Show more"}
          </button>
        )}
        <details>
          <summary>Details</summary>
          <p>
            Tool id: <code>{tool.name}</code>
          </p>
        </details>
        {tool.drifted && (
          <small role="alert">
            This tool&rsquo;s definition changed since you reviewed it, so it is
            paused.{" "}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() => onAcceptDrift(tool)}
            >
              Accept the change
            </Button>
          </small>
        )}
        {locked ? (
          <small>This tool stays off until it can be reviewed.</small>
        ) : tool.kind !== "read" ? (
          <small>
            Can change data in {sourceName}. Every call shows you the full
            request and runs once, only if you approve.
          </small>
        ) : null}
      </span>
      <select
        aria-label={`${sourceName} · ${tool.name} permission`}
        value={tool.permission === "auto" ? "approval" : tool.permission}
        disabled={locked || tool.drifted || busy !== null}
        onChange={(e) => {
          const permission = e.target.value === "approval" ? "approval" : "off";
          onPermission(tool, permission);
        }}
      >
        {!locked && <option value="approval">{PERMISSION_ASKS_FIRST}</option>}
        <option value="off">{PERMISSION_OFF}</option>
      </select>
    </div>
  );
}

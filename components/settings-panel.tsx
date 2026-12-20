"use client";
import { DemoSwitch } from "./settings/demo-switch";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useStudio } from "@/components/studio-provider";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { SignOutButton } from "@/components/auth/sign-out-button";
import {
  getSettings,
  listChatModels,
  setDefaultChatModel,
  setRoomsEnabled,
  testChatModel,
} from "@/lib/server/actions/settings";
import type {
  ChatModelOption,
  SettingsDTO,
} from "@/lib/server/settings-service";
import { ModelOptions } from "@/components/model-picker";
import { AccountEmail } from "@/components/settings/account-email";
import { ModelsBenchmark } from "@/components/settings/models-benchmark";
import { ToolApprovals } from "@/components/settings/tool-approvals";
import { listToolSources } from "@/lib/server/actions/tools";

/**
 * G10 / 001 T106 (FR-030, FR-031, FR-025): provider status (configured or missing, never
 * values), the default chat model with a test, per-persona overrides, and storage notes.
 */
const STATUS: Record<string, string> = {
  configured: "Configured",
  missing: "Not set",
  key: "Configured (key)",
  oidc: "Configured (Vercel)",
};

export function SettingsPanel() {
  const id = useId();
  const { data } = useStudio();
  const router = useRouter();
  const [settings, setSettings] = useState<SettingsDTO | null>(null);
  const [models, setModels] = useState<ChatModelOption[]>([]);
  const [choice, setChoice] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toolSummary, setToolSummary] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    void Promise.all([getSettings(), listChatModels()]).then(([s, m]) => {
      if (!live) return;
      if (s.ok) {
        setSettings(s.data);
        setChoice(s.data.defaultChosen ? s.data.defaultChatModel : "");
      } else setError(s.error.message);
      if (m.ok) setModels(m.data);
    });
    return () => {
      live = false;
    };
  }, []);

  async function save() {
    setBusy("save");
    setNotice(null);
    setError(null);
    const r = await setDefaultChatModel({ model: choice || null });
    setBusy(null);
    if (!r.ok) return setError(r.error.message);
    const s = await getSettings();
    if (s.ok) setSettings(s.data);
    setNotice("Default model saved.");
  }

  async function test() {
    setBusy("test");
    setNotice(null);
    setError(null);
    const r = await testChatModel(choice ? { model: choice } : {});
    setBusy(null);
    if (!r.ok) return setError(r.error.message);
    if (r.data.ok)
      setNotice(`The model answered in ${r.data.latencyMs ?? "?"} ms.`);
    else setError(r.data.error ?? "The model didn't answer.");
  }

  /** 002 FR-004: Rooms on or off. Off hides rooms; it never deletes them. */
  async function toggleRooms(enabled: boolean) {
    setBusy("rooms");
    setNotice(null);
    setError(null);
    const r = await setRoomsEnabled({ enabled });
    setBusy(null);
    if (!r.ok) return setError(r.error.message);
    const s = await getSettings();
    if (s.ok) setSettings(s.data);
    setNotice(
      enabled
        ? "Rooms are on."
        : "Rooms are off. Your rooms are hidden, not deleted.",
    );
    router.refresh();
  }

  const personas = Object.values(data.personas)
    .filter((p) => p.live)
    .map((p) => p.persona);
  useEffect(() => {
    let live = true;
    void Promise.all(
      personas.map(async (persona) => {
        const r = await listToolSources({ personaId: persona.id });
        if (!r.ok) return [persona.id, "Tools unavailable"] as const;
        const servers = r.data.length;
        const tools = r.data.flatMap((s) => s.tools);
        const on = tools.filter(
          (t) => t.permission !== "off" && !t.drifted,
        ).length;
        const text =
          servers === 0
            ? "No tool servers"
            : `${servers} ${servers === 1 ? "server" : "servers"} · ${on} of ${tools.length} tools on`;
        return [persona.id, text] as const;
      }),
    ).then((rows) => {
      if (live) setToolSummary(Object.fromEntries(rows));
    });
    return () => {
      live = false;
    };
    // personas identity changes every render; ids are the stable key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personas.map((p) => p.id).join(",")]);
  const label = (modelId: string) =>
    models.find((m) => m.id === modelId)?.label ?? modelId;

  return (
    <main className="editor-page">
      <div className="editor-heading">
        <div>
          <span className="eyebrow">YOUR WORKSPACE</span>
          <h1>Studio settings</h1>
          <p>Your personas, your knowledge, your control.</p>
        </div>
        <Settings2 />
      </div>

      <section className="editor-surface" aria-labelledby={`${id}-providers`}>
        <h3 id={`${id}-providers`}>Model providers</h3>
        <p>
          Keys live in your deployment&rsquo;s environment variables. This page
          shows whether they&rsquo;re set, never their values.
        </p>
        {!settings && !error && <p>Loading…</p>}
        {settings && (
          <dl className="settings-status">
            <div className="tool-setting">
              <dt>Ollama Cloud</dt>
              <dd>
                <Badge variant="outline">
                  {STATUS[settings.providers.ollama]}
                </Badge>
              </dd>
            </div>
            <div className="tool-setting">
              <dt>Vercel AI Gateway (other providers)</dt>
              <dd>
                <Badge variant="outline">
                  {STATUS[settings.providers.gateway]}
                </Badge>
              </dd>
            </div>
            <div className="tool-setting">
              <dt>OpenAI-compatible endpoint</dt>
              <dd>
                <Badge variant="outline">
                  {STATUS[settings.providers.openaiCompatible]}
                </Badge>
              </dd>
            </div>
            <div className="tool-setting">
              <dt>Embeddings</dt>
              <dd>
                {settings.embeddings === "none"
                  ? "Off (keyword search only)"
                  : settings.embeddings === "gateway"
                    ? "Through the AI Gateway"
                    : "OpenAI-compatible endpoint"}
              </dd>
            </div>
            <div className="tool-setting">
              <dt>Knowledge processing</dt>
              <dd>
                {settings.ingestion === "queue"
                  ? "Background queue"
                  : "Inline (while you wait)"}
              </dd>
            </div>
          </dl>
        )}
        {settings?.chatProvider === "missing" && (
          <p role="alert" className="text-destructive">
            No chat model provider is set. Add an Ollama Cloud key, connect the
            Vercel AI Gateway, or set an OpenAI-compatible endpoint, then
            redeploy.
          </p>
        )}
        {/* 015 US4 (#193): environment-variable names only for whoever deploys. */}
        <details className="self-hosting-details">
          <summary>Details for self-hosting</summary>
          <dl>
            <dt>Ollama Cloud</dt>
            <dd>
              <code>OLLAMA_API_KEY</code>
            </dd>
            <dt>Vercel AI Gateway</dt>
            <dd>
              <code>AI_GATEWAY_API_KEY</code>, or the project&rsquo;s OIDC token
              on Vercel
            </dd>
            <dt>OpenAI-compatible endpoint</dt>
            <dd>
              <code>OPENAI_COMPATIBLE_BASE_URL</code> and{" "}
              <code>OPENAI_COMPATIBLE_API_KEY</code>
            </dd>
          </dl>
        </details>
      </section>

      <section className="editor-surface" aria-labelledby={`${id}-model`}>
        <h3 id={`${id}-model`}>Default chat model</h3>
        <p>
          Used by every persona that doesn&rsquo;t choose its own model in its
          Soul tab.
        </p>
        <label htmlFor={`${id}-default`}>Model</label>
        <select
          id={`${id}-default`}
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          disabled={!settings}
        >
          <option value="">
            Deployment default
            {settings ? ` (${label(settings.deploymentDefault)})` : ""}
          </option>
          <ModelOptions models={models} />
        </select>
        <div className="flex gap-2">
          <Button
            type="button"
            disabled={!settings || busy !== null}
            onClick={() => void save()}
          >
            {busy === "save" ? "Saving…" : "Save"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!settings || busy !== null}
            onClick={() => void test()}
          >
            {busy === "test" ? "Testing…" : "Test this model"}
          </Button>
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </section>

      <ModelsBenchmark
        models={models}
        onDefaultChanged={async () => {
          const s = await getSettings();
          if (s.ok) {
            setSettings(s.data);
            setChoice(s.data.defaultChosen ? s.data.defaultChatModel : "");
          }
        }}
      />

      <section className="editor-surface" aria-labelledby={`${id}-personas`}>
        <h3 id={`${id}-personas`}>Personas</h3>
        {personas.length === 0 && <p>No personas yet.</p>}
        {personas.map((persona) => (
          <div className="tool-setting" key={persona.id}>
            <span>
              {persona.name}
              <small>
                {persona.chatModel
                  ? `Model: ${label(persona.chatModel)}`
                  : "Model: workspace default"}
                {toolSummary[persona.id] ? ` · ${toolSummary[persona.id]}` : ""}
              </small>
            </span>
            <span className="flex gap-3">
              <Link href={`/personas/${persona.id}/edit?tab=soul`}>
                Model &amp; soul
              </Link>
              <Link href={`/personas/${persona.id}/edit?tab=tools`}>
                Tools &amp; permissions
              </Link>
            </span>
          </div>
        ))}
        <h3>Storage</h3>
        <p>
          Personas you create, their knowledge and their conversations are saved
          to your deployment&rsquo;s database. Sample personas, when shown in
          development, are synthetic and never saved.
        </p>
      </section>

      <section className="editor-surface" aria-labelledby={`${id}-rooms`}>
        <h3 id={`${id}-rooms`}>Rooms</h3>
        <p>
          Talk to several of your personas at once. Each one answers from its
          own knowledge, and every tool call still asks you first. Turning rooms
          off hides them; it never deletes them.
        </p>
        <span className="flex items-center gap-2">
          <Switch
            checked={settings?.features.rooms ?? false}
            aria-labelledby={`${id}-rooms-switch`}
            disabled={busy !== null || !settings}
            onCheckedChange={(enabled) => void toggleRooms(enabled)}
          />
          <span id={`${id}-rooms-switch`}>Rooms</span>
        </span>
      </section>

      {/* Settings → Tool approvals: read-only counts (roadmap 027's evidence). */}
      <ToolApprovals />

      {/* 016: Settings → Public demo (off by default). */}
      {settings && (
        <DemoSwitch
          enabled={settings.features.demo === true}
          disabled={busy !== null}
        />
      )}

      <section className="editor-surface" aria-labelledby={`${id}-account`}>
        <h3 id={`${id}-account`}>Account</h3>
        <p>Signed in as {data.viewer.name}. This studio has one owner.</p>
        <ChangePasswordForm />
        <AccountEmail />
        <SignOutButton />
      </section>
    </main>
  );
}

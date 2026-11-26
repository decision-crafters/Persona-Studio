"use client";
import { useEffect, useState } from "react";
import { listChatModels } from "@/lib/server/actions/settings";
import type { ChatModelOption } from "@/lib/server/settings-service";

/**
 * 001 T107 (FR-030): a persona's own chat model, or the workspace default. Lists Ollama
 * Cloud models and, when the Vercel AI Gateway is configured, its models too.
 */
export function ModelPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string | undefined;
  onChange: (model: string | undefined) => void;
}) {
  const [models, setModels] = useState<ChatModelOption[]>([]);
  useEffect(() => {
    let live = true;
    listChatModels().then((r) => {
      if (live && r.ok) setModels(r.data);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <select
      id={id}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
    >
      <option value="">Workspace default (set in Settings)</option>
      {value && !models.some((m) => m.id === value) && (
        <option value={value}>{value}</option>
      )}
      <ModelOptions models={models} />
    </select>
  );
}

const VIA_LABEL: Record<ChatModelOption["via"], string> = {
  ollama: "Ollama Cloud",
  gateway: "Vercel AI Gateway",
  "openai-compatible": "OpenAI-compatible endpoint",
  mock: "Mock models (tests only)",
};

/** The model options, grouped by provider (and by the endpoint's configured name). */
export function ModelOptions({ models }: { models: ChatModelOption[] }) {
  const groups = new Map<string, ChatModelOption[]>();
  for (const m of models) {
    const label = m.group ?? VIA_LABEL[m.via];
    groups.set(label, [...(groups.get(label) ?? []), m]);
  }
  return (
    <>
      {[...groups].map(([label, items]) => (
        <optgroup key={label} label={label}>
          {items.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

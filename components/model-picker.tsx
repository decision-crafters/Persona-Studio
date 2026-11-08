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
  const groups = [
    ["ollama", "Ollama Cloud"],
    ["gateway", "Vercel AI Gateway"],
  ] as const;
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
      {groups.map(([via, label]) =>
        models.some((m) => m.via === via) ? (
          <optgroup key={via} label={label}>
            {models
              .filter((m) => m.via === via)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
          </optgroup>
        ) : null,
      )}
    </select>
  );
}

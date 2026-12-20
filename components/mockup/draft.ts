"use client";

import { useSyncExternalStore } from "react";
import { MOCK_PERSONA } from "./fixtures";

export type MockDraft = { name: string; purpose: string };

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function saveMockDraft(draft: MockDraft) {
  const raw = JSON.stringify(draft);
  sessionStorage.setItem("mockup-draft", raw);
  cachedRaw = raw;
  cachedDraft = draft;
  emit();
}

let cachedRaw: string | null | undefined;
let cachedDraft: MockDraft = {
  name: MOCK_PERSONA.name,
  purpose: MOCK_PERSONA.purpose,
};

function readDraft(): MockDraft {
  const raw = sessionStorage.getItem("mockup-draft");
  if (raw === cachedRaw) return cachedDraft;
  cachedRaw = raw;
  try {
    if (!raw) {
      cachedDraft = { name: MOCK_PERSONA.name, purpose: MOCK_PERSONA.purpose };
      return cachedDraft;
    }
    const saved = JSON.parse(raw) as Partial<MockDraft>;
    cachedDraft = {
      name: saved.name || MOCK_PERSONA.name,
      purpose: saved.purpose || MOCK_PERSONA.purpose,
    };
    return cachedDraft;
  } catch {
    cachedDraft = { name: MOCK_PERSONA.name, purpose: MOCK_PERSONA.purpose };
    return cachedDraft;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER_DRAFT: MockDraft = {
  name: MOCK_PERSONA.name,
  purpose: MOCK_PERSONA.purpose,
};

export function useMockDraft(): MockDraft {
  return useSyncExternalStore(subscribe, readDraft, () => SERVER_DRAFT);
}

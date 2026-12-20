"use client";

import { useSyncExternalStore } from "react";
import { MOCK_PERSONA } from "./fixtures";

export type MockDraft = { name: string; purpose: string };

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

const SERVER_DRAFT: MockDraft = {
  name: MOCK_PERSONA.name,
  purpose: MOCK_PERSONA.purpose,
};

let cachedRaw: string | null | undefined;
let cachedDraft: MockDraft = SERVER_DRAFT;

function storageGet(): string | null {
  try {
    return sessionStorage.getItem("mockup-draft");
  } catch {
    return cachedRaw ?? null;
  }
}

function storageSet(raw: string) {
  try {
    sessionStorage.setItem("mockup-draft", raw);
  } catch {
    /* Keep the in-memory draft when the browser blocks storage. */
  }
}

export function saveMockDraft(draft: MockDraft) {
  const raw = JSON.stringify(draft);
  storageSet(raw);
  cachedRaw = raw;
  cachedDraft = draft;
  emit();
}

function readDraft(): MockDraft {
  const raw = storageGet();
  if (raw === cachedRaw) return cachedDraft;
  cachedRaw = raw;
  try {
    if (!raw) {
      cachedDraft = SERVER_DRAFT;
      return cachedDraft;
    }
    const saved = JSON.parse(raw) as Partial<MockDraft>;
    cachedDraft = {
      name: saved.name || MOCK_PERSONA.name,
      purpose: saved.purpose || MOCK_PERSONA.purpose,
    };
    return cachedDraft;
  } catch {
    cachedDraft = SERVER_DRAFT;
    return cachedDraft;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMockDraft(): MockDraft {
  return useSyncExternalStore(subscribe, readDraft, () => SERVER_DRAFT);
}

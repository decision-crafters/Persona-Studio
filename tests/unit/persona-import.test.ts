import { describe, expect, it } from "vitest";
import {
  exportPersonaFile,
  MAX_PERSONA_FILE_BYTES,
  parsePersonaFile,
  personaFileName,
  PERSONA_FORMAT,
} from "@/lib/persona-format";

/**
 * 001 T098 (FR-006, FR-025; R5 owner decisions 2026-11-08): import reports imported and
 * unsupported fields; memories and tool sources are never imported; export is an
 * allow-list, includes memories only when opted in, and never carries credentials.
 */
const persona = {
  name: "Wren",
  identity: "Harbor archivist",
  backstory: "Keeps the ferry logs.",
  values: ["Accuracy", "Care"],
  voiceGuide: "Plain and warm.",
  warmth: 80,
  directness: 55,
  boundaries: ["Never fabricate sources or citations."],
  accent: "#91bce6",
  avatar: { kind: "preset" as const, index: 3 },
};

const file = (
  extra: Record<string, unknown> = {},
  p: Record<string, unknown> = {},
) =>
  JSON.stringify({
    format: PERSONA_FORMAT,
    formatVersion: 1,
    exportedAt: "2026-11-08T00:00:00.000Z",
    persona: { ...exportPersonaFile(persona).persona, ...p },
    ...extra,
  });

describe("persona export (FR-006, FR-025)", () => {
  it("writes only the allow-listed fields", () => {
    const out = exportPersonaFile(
      {
        ...persona,
        // Anything else on the row is ignored, whatever it is.
        authHeaderCiphertext: Buffer.from("secret"),
        ownerId: "owner-1",
      } as typeof persona,
      { now: new Date("2026-11-08T00:00:00Z") },
    );
    expect(Object.keys(out).sort()).toEqual(
      ["exportedAt", "format", "formatVersion", "persona"].sort(),
    );
    expect(Object.keys(out.persona).sort()).toEqual(
      [
        "accent",
        "avatarPreset",
        "backstory",
        "boundaries",
        "directness",
        "identity",
        "name",
        "values",
        "voiceGuide",
        "warmth",
      ].sort(),
    );
    expect(JSON.stringify(out)).not.toMatch(/secret|ciphertext|owner-1/i);
  });

  it("includes memories only when the owner opts in", () => {
    expect(exportPersonaFile(persona)).not.toHaveProperty("memories");
    expect(
      exportPersonaFile(persona, { memories: ["Likes tide tables."] }).memories,
    ).toEqual(["Likes tide tables."]);
  });

  it("leaves out an uploaded avatar image (a path in this deployment)", () => {
    const out = exportPersonaFile({
      ...persona,
      avatar: { kind: "image", blobPath: "avatars/o/p/x.png" },
    });
    expect(out.persona).not.toHaveProperty("avatarPreset");
    expect(JSON.stringify(out)).not.toContain("avatars/");
  });

  it("names the file safely", () => {
    expect(personaFileName("Wren / Harbor ✨")).toBe(
      "wren-harbor.persona.json",
    );
    expect(personaFileName("✨")).toBe("persona.persona.json");
  });
});

describe("persona import (FR-006)", () => {
  it("round-trips an export and lists every imported field", () => {
    const r = parsePersonaFile(JSON.stringify(exportPersonaFile(persona)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fields).toMatchObject({
      name: "Wren",
      values: ["Accuracy", "Care"],
      warmth: 80,
      accent: "#91bce6",
      avatarPreset: 3,
    });
    expect(r.imported).toEqual(
      expect.arrayContaining([
        "Name",
        "Identity",
        "Voice",
        "Values",
        "Boundaries",
      ]),
    );
    expect(r.unsupported).toEqual([]);
  });

  it("never imports memories or tool sources, and says so", () => {
    const r = parsePersonaFile(
      file({ memories: ["x"], toolSources: [{ url: "https://a" }], extra: 1 }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.unsupported.map((u) => u.field).sort()).toEqual(
      ["extra", "memories", "toolSources"].sort(),
    );
    expect(JSON.stringify(r.fields)).not.toMatch(/memories|toolSources/);
  });

  it("reports invalid or unknown persona fields instead of dropping them silently", () => {
    const r = parsePersonaFile(
      file(
        {},
        {
          identity: "x".repeat(141),
          warmth: 150,
          accent: "red",
          values: Array.from({ length: 13 }, (_, i) => `v${i}`),
          mood: "sunny",
        },
      ),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.unsupported.map((u) => u.field).sort()).toEqual(
      ["Accent color", "Identity", "Values", "Warmth", "persona.mood"].sort(),
    );
    expect(r.fields.identity).toBe("");
    expect(r.fields.warmth).toBe(75);
  });

  it.each([
    ["not JSON", "{nope", /valid JSON/],
    [
      "another format",
      JSON.stringify({ format: "x", formatVersion: 1 }),
      /isn't a Persona Studio/,
    ],
    [
      "a newer format",
      file().replace('"formatVersion":1', '"formatVersion":2'),
      /version 2/,
    ],
    ["no name", file({}, { name: "  " }), /no usable persona name/],
  ])("refuses %s", (_n, text, message) => {
    const r = parsePersonaFile(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(message);
  });

  it("refuses an oversized file before parsing it", () => {
    const r = parsePersonaFile("{}", MAX_PERSONA_FILE_BYTES + 1);
    expect(r.ok).toBe(false);
  });
});

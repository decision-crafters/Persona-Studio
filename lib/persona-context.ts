import type { CSSProperties } from "react";
import type { Persona } from "./types";
export function personaStyle(persona: Persona): CSSProperties {
  return {
    "--persona-accent": persona.accent,
    "--primary": persona.accent,
    "--ring": persona.accent,
  } as CSSProperties;
}

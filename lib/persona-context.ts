import type { CSSProperties } from "react";
import { contrastRatio, parseColor } from "./design/contrast";
import { deltaE } from "./design/oklab";
import { TOKEN_VALUES } from "./design/token-values";
import type { Persona } from "./types";

/**
 * A persona's colour marks its identity only (015 FR-010, DESIGN.md Colors): the avatar
 * ring, its name, its chip in a room, a card's edge. It never replaces the primary
 * accent or the focus ring, so Save, Send and focus look the same for every persona.
 */
export function personaStyle(persona: Persona): CSSProperties {
  return {
    "--persona-accent": persona.accent,
    "--persona-accent-text": accentText(persona.accent),
  } as CSSProperties;
}

/**
 * The readable text colour on a persona colour, as a token reference: the dark
 * background or the light foreground, whichever contrasts more (analyze U2).
 */
export function accentText(
  accent: string,
): "var(--background)" | "var(--foreground)" {
  if (!parseColor(accent) || parseColor(accent)!.a < 1)
    return "var(--background)";
  const onDark = contrastRatio(TOKEN_VALUES["--background"], accent);
  const onLight = contrastRatio(TOKEN_VALUES["--foreground"], accent);
  return onDark >= onLight ? "var(--background)" : "var(--foreground)";
}

/**
 * True when a persona colour is close to the primary lime, so its identity marks get a
 * thin neutral ring to stay distinct from primary buttons (015 research R7).
 */
export function nearPrimary(accent: string): boolean {
  if (!parseColor(accent)) return false;
  return deltaE(accent, TOKEN_VALUES["--primary"]) < 0.05;
}

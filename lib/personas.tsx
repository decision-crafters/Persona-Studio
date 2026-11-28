import type { Persona } from "./types";
import { presetPositions } from "./mock-data";
import { accentText, nearPrimary } from "./persona-context";
export type { Persona } from "./types";

export function Portrait({
  persona,
  size = 48,
  decorative = false,
  neutral = false,
}: {
  persona: Pick<Persona, "name" | "avatar" | "accent">;
  size?: number;
  /**
   * 015 US5 (#194, R20): a placeholder before a portrait is chosen (the new-persona
   * form): initials on a neutral fill, with no preset and no persona colour.
   */
  neutral?: boolean;
  /**
   * Inside a link or button that already names its action, the portrait adds no
   * information and its label would clash with the control's name (WCAG 2.5.3).
   */
  decorative?: boolean;
}) {
  const position =
    !neutral && persona.avatar.kind === "preset"
      ? presetPositions[persona.avatar.index]
      : undefined;
  const image =
    !neutral && persona.avatar.kind === "image"
      ? persona.avatar.blobPath
      : undefined;
  return (
    <span
      {...(decorative
        ? { "aria-hidden": true }
        : {
            role: "img",
            "aria-label": `${persona.name || "New persona"} portrait`,
          })}
      className="portrait"
      style={{
        width: size,
        height: size,
        // The persona's colour is its identity mark (015 FR-010). Close to the primary
        // lime, a thin neutral ring keeps it distinct from primary buttons (R7).
        outline: neutral
          ? "1px dashed var(--border-strong)"
          : `2px solid ${persona.accent}`,
        outlineOffset: 2,
        ...(!neutral && nearPrimary(persona.accent)
          ? { boxShadow: "0 0 0 1px var(--border)" }
          : {}),
        backgroundPosition: position,
        ...(image
          ? {
              backgroundImage: `url(${JSON.stringify(image)})`,
              backgroundSize: "cover",
            }
          : !position
            ? {
                backgroundImage: "none",
                backgroundColor: neutral
                  ? "var(--fill-raised)"
                  : persona.accent,
                color: neutral
                  ? "var(--text-light)"
                  : accentText(persona.accent),
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: size * 0.36,
              }
            : {}),
      }}
      // Initials are drawn by CSS (::before), not as text: inside a labelled link or
      // button, text would have to appear in the control's name (WCAG 2.5.3).
      data-initials={
        !image && !position
          ? persona.name.slice(0, 2).toUpperCase() || "+"
          : undefined
      }
    />
  );
}

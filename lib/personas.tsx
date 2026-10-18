import type { Persona } from "./types";
import { presetPositions } from "./mock-data";
export type { Persona } from "./types";

export function Portrait({
  persona,
  size = 48,
}: {
  persona: Pick<Persona, "name" | "avatar" | "accent">;
  size?: number;
}) {
  const position =
    persona.avatar.kind === "preset"
      ? presetPositions[persona.avatar.index]
      : undefined;
  const image =
    persona.avatar.kind === "image" ? persona.avatar.blobPath : undefined;
  return (
    <span
      role="img"
      aria-label={`${persona.name || "New persona"} portrait`}
      className="portrait"
      style={{
        width: size,
        height: size,
        outline: `2px solid ${persona.accent}`,
        outlineOffset: 2,
        backgroundPosition: position,
        ...(image
          ? {
              backgroundImage: `url(${JSON.stringify(image)})`,
              backgroundSize: "cover",
            }
          : !position
            ? {
                backgroundImage: "none",
                backgroundColor: persona.accent,
                color: "#131515",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: size * 0.36,
              }
            : {}),
      }}
    >
      {!image && !position
        ? persona.name.slice(0, 2).toUpperCase() || "+"
        : null}
    </span>
  );
}

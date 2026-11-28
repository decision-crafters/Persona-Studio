import { describe, expect, it } from "vitest";
import { topbarTitle } from "@/components/studio-topbar";
import type { PersonaData, Room } from "@/lib/types";

// 015 US5 (T045; audit R10): every studio route has a page name, never "Not found".
const personas = {
  p1: { persona: { id: "p1", name: "Wren" } },
} as unknown as Record<string, PersonaData>;
const rooms = [{ id: "r1", name: "Planning" }] as Room[];
const t = (path: string) => topbarTitle(path, personas, rooms);

describe("topbarTitle", () => {
  it("names Artifacts and an artifact", () => {
    expect(t("/artifacts")).toBe("Artifacts");
    expect(t("/artifacts/a1")).toBe("Artifacts / Artifact");
  });
  it("names the research pages", () => {
    expect(t("/personas/p1/research")).toBe("Wren / Research");
    expect(t("/personas/p1/research/run1")).toBe(
      "Wren / Research / Research run",
    );
  });
  it("keeps the existing names", () => {
    expect(t("/studio")).toBe("Persona library");
    expect(t("/personas/new")).toBe("New persona");
    expect(t("/personas/p1/edit")).toBe("Wren / Edit persona");
    expect(t("/personas/p1/chat/c1")).toBe("Wren");
    expect(t("/rooms")).toBe("Rooms");
    expect(t("/rooms/r1")).toBe("Planning");
    expect(t("/runs")).toBe("Runs");
    expect(t("/settings")).toBe("Settings");
    expect(t("/evolution")).toBe("Soul evolution");
  });
  it("says Not found for an unknown page", () => {
    expect(t("/nope")).toBe("Not found");
    expect(t("/personas/missing/research")).toBe("Not found");
  });
});

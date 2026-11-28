"use client";
import Link from "next/link";
import { Menu, Sparkles } from "lucide-react";
import type { PersonaData, Room, StudioViewer } from "@/lib/types";
import { useStudio } from "./studio-provider";
/**
 * The page name after the workspace in the top bar. 015 US5 (#194, R10): Artifacts and
 * the research pages had no entry and fell through to "Not found".
 */
export function topbarTitle(
  pathname: string,
  personas: Record<string, PersonaData>,
  rooms: Room[],
): string {
  const segments = pathname.split("/");
  if (pathname === "/studio") return "Persona library";
  if (pathname === "/personas/new") return "New persona";
  const persona = segments[1] === "personas" && personas[segments[2]]?.persona;
  if (persona) {
    if (segments[3] === "edit") return `${persona.name} / Edit persona`;
    if (segments[3] === "research")
      return segments[4]
        ? `${persona.name} / Research / Research run`
        : `${persona.name} / Research`;
    return persona.name;
  }
  if (segments[1] === "rooms")
    return rooms.find((r) => r.id === segments[2])?.name ?? "Rooms";
  if (segments[1] === "artifacts")
    return segments[2] ? "Artifacts / Artifact" : "Artifacts";
  const fixed: Record<string, string> = {
    "/evolution": "Soul evolution",
    "/settings": "Settings",
    "/runs": "Runs",
  };
  return fixed[pathname] ?? "Not found";
}

export function StudioTopbar({
  viewer,
  pathname,
  personas,
  rooms,
  mobileOpen,
  onMenu,
}: {
  viewer: StudioViewer;
  pathname: string;
  personas: Record<string, PersonaData>;
  rooms: Room[];
  mobileOpen: boolean;
  onMenu: () => void;
}) {
  const title = topbarTitle(pathname, personas, rooms);
  return (
    <header className="topbar">
      <div className="flex items-center gap-3">
        <button
          className="mobile-menu"
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
          aria-controls="studio-navigation"
          onClick={onMenu}
        >
          <Menu size={20} />
        </button>
        <Link href="/studio" className="breadcrumb-muted">
          {viewer.workspace}
        </Link>
        <span className="breadcrumb-slash" aria-hidden="true">
          /
        </span>
        <span>{title}</span>
      </div>
      <div className="topbar-right">
        {useStudio().data.features?.evolution && (
          <Link href="/evolution" aria-label="View updates">
            <Sparkles size={16} />
          </Link>
        )}
        <span className="profile-avatar small">{viewer.initials}</span>
      </div>
    </header>
  );
}

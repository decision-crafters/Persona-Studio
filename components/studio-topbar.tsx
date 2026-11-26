"use client";
import Link from "next/link";
import { Menu, Sparkles } from "lucide-react";
import type { PersonaData, Room, StudioViewer } from "@/lib/types";
import { useStudio } from "./studio-provider";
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
  const segments = pathname.split("/");
  const persona = personas[segments[2]]?.persona;
  const title =
    pathname === "/studio"
      ? "Persona library"
      : pathname === "/personas/new"
        ? "New persona"
        : persona
          ? `${persona.name}${segments[3] === "edit" ? " / Edit persona" : ""}`
          : pathname.startsWith("/rooms")
            ? (rooms.find((r) => r.id === segments[2])?.name ?? "Rooms")
            : pathname === "/evolution"
              ? "Soul evolution"
              : pathname === "/settings"
                ? "Settings"
                : pathname === "/runs"
                  ? "Runs"
                  : "Not found";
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

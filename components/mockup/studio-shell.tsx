"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { MockupStudioNav } from "./studio-nav";
import { useMockDraft } from "./draft";

function titleFor(pathname: string, name: string) {
  if (pathname.startsWith("/mockup/edit")) return `${name} / Edit persona`;
  if (pathname.startsWith("/mockup/create")) return "New persona";
  if (pathname.startsWith("/mockup/runs")) return "Runs";
  if (pathname.startsWith("/mockup/artifacts")) return "Artifacts";
  if (pathname.startsWith("/mockup/settings")) return "Settings";
  if (pathname.startsWith("/mockup/chat")) return name;
  return "Persona library";
}

export function MockupStudioShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { name } = useMockDraft();
  const [open, setOpen] = useState(false);
  return (
    <div className="studio-shell">
      <MockupStudioNav open={open} onNavigate={() => setOpen(false)} />
      {open && (
        <button
          type="button"
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div>
            <button
              type="button"
              className="mobile-menu"
              aria-label="Open navigation"
              aria-expanded={open}
              aria-controls="studio-navigation"
              onClick={() => setOpen((value) => !value)}
            >
              <Menu size={20} />
            </button>
            <Link href="/mockup/chat" className="breadcrumb-muted">
              My studio
            </Link>
            <span className="breadcrumb-slash" aria-hidden="true">
              /
            </span>
            <span>{titleFor(pathname, name)}</span>
          </div>
          <div className="topbar-right">
            <span className="profile-avatar small">EO</span>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

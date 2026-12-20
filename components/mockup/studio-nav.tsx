"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Aperture,
  CalendarClock,
  Files,
  HelpCircle,
  LayoutGrid,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { Portrait } from "@/lib/personas";
import { MOCK_PERSONA } from "./fixtures";
import { useMockDraft } from "./draft";

export function MockupStudioNav({
  open = false,
  onNavigate,
}: {
  open?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { name } = useMockDraft();
  const active = (href: string) => pathname === href;
  return (
    <aside
      id="studio-navigation"
      className={open ? "sidebar mobile-open" : "sidebar"}
      aria-label="Studio navigation"
    >
      <Link href="/mockup/chat" className="brand" onClick={onNavigate}>
        <Aperture size={25} />
        <span>
          persona<span className="brand-light">studio</span>
          <span className="brand-dot">.</span>
        </span>
      </Link>
      <div className="workspace">
        <span className="workspace-icon" aria-hidden="true">
          S
        </span>
        <span>
          My studio
          <small>Personal workspace</small>
        </span>
      </div>
      <div className="nav-section-label">WORKSPACE</div>
      <nav>
        <Link
          href="/mockup/chat"
          className={active("/mockup/chat") ? "nav-item active" : "nav-item"}
          aria-current={active("/mockup/chat") ? "page" : undefined}
          onClick={onNavigate}
        >
          <LayoutGrid />
          Persona library
          <small>1</small>
        </Link>
        <Link
          href="/mockup/artifacts"
          className={
            active("/mockup/artifacts") ? "nav-item active" : "nav-item"
          }
          aria-current={active("/mockup/artifacts") ? "page" : undefined}
          onClick={onNavigate}
        >
          <Files />
          Artifacts
        </Link>
        <Link
          href="/mockup/runs"
          className={active("/mockup/runs") ? "nav-item active" : "nav-item"}
          aria-current={active("/mockup/runs") ? "page" : undefined}
          onClick={onNavigate}
        >
          <CalendarClock />
          Runs
          <small>1</small>
        </Link>
      </nav>
      <div className="nav-section-label recent-label">YOUR PERSONAS</div>
      <div className="sidebar-personas">
        <Link
          href="/mockup/chat"
          onClick={onNavigate}
          className={
            pathname.startsWith("/mockup/chat") ||
            pathname.startsWith("/mockup/edit")
              ? "persona-nav active"
              : "persona-nav"
          }
        >
          <Portrait persona={{ ...MOCK_PERSONA, name }} size={27} />
          <span className="persona-nav-name">{name}</span>
          <small className="sample-tag">Sample</small>
        </Link>
      </div>
      <div className="sidebar-bottom">
        <div className="studio-note">
          <span className="note-icon">
            <ShieldCheck size={17} />
          </span>
          <b>A little more human.</b>
          <p>
            Grounded in knowledge.
            <br />
            Designed to grow with you.
          </p>
          <Link href="/mockup" onClick={onNavigate}>
            Meet Persona Studio
          </Link>
        </div>
        <Link
          href="/mockup/settings"
          className={
            active("/mockup/settings") ? "nav-item active" : "nav-item"
          }
          aria-current={active("/mockup/settings") ? "page" : undefined}
          onClick={onNavigate}
        >
          <Settings2 />
          Settings
        </Link>
        <Link href="/mockup" className="nav-item" onClick={onNavigate}>
          <HelpCircle />
          Help &amp; getting started
        </Link>
        <div className="profile">
          <span className="profile-avatar">EO</span>
          <span>
            Example Owner
            <small>Owner</small>
          </span>
        </div>
      </div>
    </aside>
  );
}

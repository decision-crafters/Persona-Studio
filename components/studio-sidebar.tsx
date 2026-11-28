"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Aperture,
  ArrowUpRight,
  CalendarClock,
  Files,
  HelpCircle,
  LayoutGrid,
  MessageCircle,
  MoreHorizontal,
  Settings2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { PersonaData, Room, StudioViewer } from "@/lib/types";
import { Portrait } from "@/lib/personas";
import { cn } from "@/lib/utils";
import { SAMPLE_PERSONA_IDS } from "@/lib/mock-data";
import { QuickCreateDialog } from "./library/quick-create-dialog";
import { useStudio } from "./studio-provider";
import { countRunsNeedingOwner } from "@/lib/server/actions/schedules";

/**
 * 012 US2 (T055): how many scheduled runs wait for the owner. Refreshed on navigation and
 * every 60 seconds while the page is visible; null when it can't be read (not signed in).
 */
function useWaitingRuns(enabled: boolean, pathname: string): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      void countRunsNeedingOwner().then((r) => {
        if (live) setCount(r.ok ? r.data.count : null);
      });
    };
    read();
    const t = setInterval(read, 60_000);
    document.addEventListener("visibilitychange", read);
    return () => {
      live = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", read);
    };
  }, [enabled, pathname]);
  return count;
}
const NO_FEATURES = { rooms: false, evolution: false };

export function StudioSidebar({
  viewer,
  personas,
  rooms,
  pathname,
  open,
  onNavigate,
  onDialog,
}: {
  viewer: StudioViewer;
  personas: PersonaData[];
  rooms: Room[];
  pathname: string;
  open: boolean;
  onNavigate: () => void;
  onDialog: (name: string) => void;
}) {
  const features = useStudio().data.features ?? NO_FEATURES;
  // Scheduled runs exist only for saved personas (the demo data has none).
  const hasLive = personas.some((p) => p.live);
  const waiting = useWaitingRuns(hasLive, pathname);
  const active = (href: string) =>
    href === "/studio"
      ? pathname === "/studio" || pathname.startsWith("/personas")
      : pathname.startsWith(href);
  return (
    <aside
      id="studio-navigation"
      className={cn("sidebar", open && "mobile-open")}
      aria-label="Studio navigation"
    >
      <Link href="/studio" className="brand" onClick={onNavigate}>
        <Aperture size={25} />
        <span>
          persona<span className="brand-light">studio</span>
          <span className="brand-dot">.</span>
        </span>
      </Link>
      {/* 015 US5 (#194, R22): a label, not a switcher; there is one workspace, and
          Account details (beside your name below) is the single way into it. */}
      <div className="workspace">
        <span className="workspace-icon" aria-hidden="true">
          S
        </span>
        <span>
          {viewer.workspace}
          <small>Personal workspace</small>
        </span>
      </div>
      <div className="nav-section-label">WORKSPACE</div>
      <nav>
        {[
          {
            href: "/studio",
            label: "Persona library",
            Icon: LayoutGrid,
            count: personas.length,
          },
          {
            href: "/artifacts",
            label: "Artifacts",
            Icon: Files,
            count: null as number | null,
          },
          {
            href: "/rooms",
            label: "Rooms",
            Icon: MessageCircle,
            count: rooms.length,
          },
          {
            href: "/evolution",
            label: "Soul evolution",
            Icon: Sparkles,
            count: personas.reduce((sum, p) => sum + p.pendingUpdates, 0),
          },
        ]
          // Rooms and Soul evolution are later phases: hidden until enabled (T108).
          .filter(
            ({ href }) =>
              (href !== "/rooms" || features.rooms) &&
              (href !== "/evolution" || features.evolution),
          )
          .map(({ href, label, Icon, count }) => (
            <Link
              key={href}
              href={href}
              className={cn("nav-item", active(href) && "active")}
              aria-current={active(href) ? "page" : undefined}
              onClick={onNavigate}
            >
              <Icon />
              {label}
              {count == null ? null : <small>{count}</small>}
            </Link>
          ))}
        {hasLive && (
          <Link
            href="/runs"
            className={cn("nav-item", active("/runs") && "active")}
            aria-current={active("/runs") ? "page" : undefined}
            // The name starts with the visible text ("Runs 2"), as axe requires.
            aria-label={waiting ? `Runs ${waiting} waiting for you` : undefined}
            onClick={onNavigate}
          >
            <CalendarClock />
            {/* Name: "Runs, 2 waiting for you", built from the visible text (009 a11y). */}
            Runs{waiting ? " " : null}
            {waiting ? <small>{waiting}</small> : null}
          </Link>
        )}
      </nav>
      <div className="nav-section-label recent-label">
        YOUR PERSONAS
        <QuickCreateDialog trigger="icon" onCreated={onNavigate} />
      </div>
      <div className="sidebar-personas">
        {personas.map(({ persona: p, pendingUpdates }) => (
          <Link
            key={p.id}
            href={`/personas/${p.id}`}
            onClick={onNavigate}
            className={cn(
              "persona-nav",
              pathname.split("/")[2] === p.id && "active",
            )}
          >
            <Portrait persona={p} size={27} />
            <span className="persona-nav-name" title={p.name}>
              {p.name}
            </span>
            {SAMPLE_PERSONA_IDS.has(p.id) && (
              <small
                className="sample-tag"
                title="Synthetic sample persona (demo data)"
              >
                Sample
              </small>
            )}
            <i className={cn("status-dot", !pendingUpdates && "muted-dot")} />
          </Link>
        ))}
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
          <button
            onClick={() => {
              onNavigate();
              onDialog("about");
            }}
          >
            Meet Persona Studio <ArrowUpRight size={13} />
          </button>
        </div>
        <Link
          href="/settings"
          className={cn("nav-item", active("/settings") && "active")}
          aria-current={active("/settings") ? "page" : undefined}
          onClick={onNavigate}
        >
          <Settings2 />
          Settings
        </Link>
        <button
          className="nav-item"
          onClick={() => {
            onNavigate();
            onDialog("help");
          }}
        >
          <HelpCircle />
          Help &amp; getting started
          <ArrowUpRight className="ml-auto" />
        </button>
        <div className="profile">
          <span className="profile-avatar">{viewer.initials}</span>
          <span>
            {viewer.name}
            <small>{viewer.plan}</small>
          </span>
          <button
            aria-label="Account details"
            onClick={() => {
              onNavigate();
              onDialog("workspace");
            }}
          >
            <MoreHorizontal size={18} />
          </button>
        </div>
      </div>
    </aside>
  );
}

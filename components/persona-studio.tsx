"use client";
import { useRef, useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  GitBranch,
  Globe,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Triangle,
  Users,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { QuickCreateDialog } from "@/components/library/quick-create-dialog";
import type { PersonaData, Room, ToolSource } from "@/lib/types";
import { Portrait } from "@/lib/personas";
import { personaStyle } from "@/lib/persona-context";
import { cn } from "@/lib/utils";
import { useStudio } from "./studio-provider";
import { LocalTime } from "@/components/local-time";
import { plural } from "@/lib/plural";
export function ToolIcons({ sources }: { sources: ToolSource[] }) {
  return (
    <div className="tool-icons">
      {sources.map((source) => (
        <span
          title={`${source.name} · ${plural(source.tools.length, "tool")}`}
          key={source.id}
        >
          {source.name === "Notion" ? (
            <b className="notion-icon">N</b>
          ) : source.name === "Google Drive" ? (
            <Triangle size={15} />
          ) : source.name === "GitHub" ? (
            <GitBranch size={14} />
          ) : (
            <Globe size={14} />
          )}
        </span>
      ))}
    </div>
  );
}
export default function PersonaStudio({
  personas,
  rooms,
}: {
  personas: PersonaData[];
  rooms: Room[];
}) {
  const features = useStudio().data.features ?? {
    rooms: false,
    evolution: false,
  };
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        search.current?.focus();
      }
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);
  const visible = personas
    .filter(
      ({ persona: p, pendingUpdates }) =>
        `${p.name} ${p.identity} ${p.backstory}`
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (filter !== "updates" || pendingUpdates > 0),
    )
    .sort((a, b) =>
      sort
        ? a.persona.name.localeCompare(b.persona.name)
        : b.persona.updatedAt.localeCompare(a.persona.updatedAt),
    );
  return (
    <main className="library-content">
      <section className="page-heading">
        <div className="eyebrow">
          <span />
          YOUR PERSONAL COLLECTIVE
        </div>
        <div className="heading-row">
          <div>
            <h1>Good company. Better thinking.</h1>
            <p>
              Different perspectives. Shared curiosity. A space to think beyond
              yourself.
            </p>
          </div>
          {/* 015 US3 (#192): one primary action. Quick create and Rooms say what they do. */}
          <div className="heading-actions-wrap">
            <div className="heading-actions">
              {features.rooms && (
                <Link
                  className={buttonVariants({ variant: "outline" })}
                  href="/rooms"
                >
                  <Users data-icon="inline-start" />
                  Rooms
                </Link>
              )}
              <QuickCreateDialog describedBy="quick-create-hint" />
              <Link className={buttonVariants()} href="/personas/new">
                <Plus data-icon="inline-start" />
                New persona
              </Link>
            </div>
            <p id="quick-create-hint" className="heading-hint">
              Quick create starts a persona from just a name.
            </p>
          </div>
        </div>
      </section>
      <section className="library-toolbar">
        <div className="library-tabs">
          <button
            className={cn(filter === "all" && "selected")}
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            Your personas <span>{personas.length}</span>
          </button>
          <button
            className={cn(filter === "updates" && "selected")}
            aria-pressed={filter === "updates"}
            onClick={() => setFilter("updates")}
          >
            With updates{" "}
            <span>{personas.filter((p) => p.pendingUpdates > 0).length}</span>
          </button>
        </div>
        <div className="toolbar-search">
          <Search size={15} />
          <input
            ref={search}
            aria-label="Search personas"
            placeholder="Find a persona..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>⌘ K</kbd>
        </div>
        <button
          className="sort-button"
          aria-label={`Sort: ${sort ? "Name" : "Recent"}`}
          title="Toggle alphabetical sorting"
          aria-pressed={sort}
          onClick={() => setSort(!sort)}
        >
          <ArrowDownUp size={15} />
          <span>Sort: {sort ? "Name" : "Recent"}</span>
        </button>
      </section>
      <div className="persona-grid">
        {visible.map(
          ({
            persona: p,
            knowledge,
            toolSources,
            pendingUpdates,
            cardClass,
          }) => (
            <article
              className={cn("persona-card", cardClass)}
              style={personaStyle(p)}
              key={p.id}
            >
              <div className="card-top">
                <Link
                  href={`/personas/${p.id}`}
                  aria-label={`Chat with ${p.name}`}
                >
                  <Portrait persona={p} size={58} decorative />
                </Link>
                {features.evolution && pendingUpdates > 0 && (
                  <Link href="/evolution" className="evolution-badge">
                    <Sparkles size={11} />
                    {plural(pendingUpdates, "update")}
                  </Link>
                )}
                <Link
                  href={`/personas/${p.id}/edit?tab=soul`}
                  className="card-more"
                  aria-label={`Edit ${p.name}`}
                >
                  <MoreHorizontal size={18} />
                </Link>
              </div>
              <Link className="card-identity" href={`/personas/${p.id}`}>
                <h2>{p.name}</h2>
                <span>{p.identity}</span>
              </Link>
              {/* #191: a short, clamped bio; none at all when there is no bio (the
                  identity line above already describes the persona). */}
              {p.backstory.trim() && (
                <p className="persona-summary">{p.backstory}</p>
              )}
              <div className="card-knowledge">
                <span>
                  <BookOpen size={14} />
                  {plural(knowledge.length, "source")}
                </span>
                <span className="mini-divider" />
                <ToolIcons sources={toolSources} />
              </div>
              <footer className="card-footer">
                <span>
                  <Sparkles size={11} />
                  Version {p.version}
                </span>
                <Link
                  href={`/personas/${p.id}`}
                  aria-label={`Start chat with ${p.name}`}
                  className="flex items-center gap-2"
                >
                  <MessageCircle size={14} />
                  <span>Chat</span>
                  <ArrowUpRight size={13} />
                </Link>
              </footer>
            </article>
          ),
        )}
      </div>
      {!visible.length && (
        <div className="empty-state">
          <Search />
          {/* 015 US5 (#194, R13): the updates filter isn't a search. */}
          {filter === "updates" && !query ? (
            <>
              <h3>No personas have updates</h3>
              <p>
                Suggested soul changes appear here when a persona has some to
                review.
              </p>
            </>
          ) : (
            <>
              <h3>No personas found</h3>
              <p>Try a different name or clear your search.</p>
            </>
          )}
          <Button
            variant="outline"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            Clear filters
          </Button>
        </div>
      )}
      <Link className="create-persona-row" href="/personas/new">
        <span className="add-circle">
          <Plus size={15} />
        </span>
        <span>A new perspective starts with a new persona.</span>
        <b>
          Create your own <ArrowRight size={14} />
        </b>
      </Link>
      {features.rooms && (
        <section className="rooms-section">
          <div className="section-heading">
            <div>
              <h2>
                Your rooms <span>{rooms.length}</span>
              </h2>
              <p>A few minds are better than one.</p>
            </div>
            <Link href="/rooms" className="flex items-center gap-2">
              View all rooms
              <ArrowRight size={14} />
            </Link>
          </div>
          <div className="rooms-grid">
            {rooms.map((room) => (
              <Link
                className="room-card"
                key={room.id}
                href={`/rooms/${room.id}`}
              >
                <div className="room-card-main">
                  <span className="room-symbol">
                    <Users size={20} />
                  </span>
                  <div>
                    <h3>
                      {room.name}
                      <ArrowUpRight size={14} />
                    </h3>
                    <p>{room.description}</p>
                  </div>
                </div>
                <div className="room-footer">
                  <div className="avatar-stack">
                    {room.members.map((id) => {
                      const p = personas.find(
                        (entry) => entry.persona.id === id,
                      )?.persona;
                      return p ? (
                        <Portrait persona={p} key={p.id} size={25} />
                      ) : null;
                    })}
                    <span>+ you</span>
                  </div>
                  <span className="room-mode">
                    <span />
                    {room.mode}
                  </span>
                  <small>
                    <LocalTime iso={room.time} withDate />
                  </small>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
      <footer className="library-footer">
        <ShieldCheck size={13} />
        <span>Your personas, your knowledge, your space.</span>
      </footer>
    </main>
  );
}

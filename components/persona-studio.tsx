"use client";

import { useState } from "react";
import {
  Aperture,
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Command,
  Compass,
  FileText,
  GitBranch,
  Globe,
  HelpCircle,
  LayoutGrid,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Triangle,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  initialPersonas,
  initialRooms,
  Persona,
  Portrait,
} from "@/lib/personas";
import { cn } from "@/lib/utils";
import { ChatView } from "./studio-chat";
import { PersonaEditor, EvolutionReview } from "./studio-editor";

export function ToolIcons({ tools }: { tools: string[] }) {
  return (
    <div className="tool-icons">
      {tools.map((t) => (
        <span
          title={
            t === "notion"
              ? "Notion"
              : t === "drive"
                ? "Google Drive"
                : t === "code"
                  ? "GitHub"
                  : "Web search"
          }
          key={t}
        >
          {t === "notion" ? (
            <b className="notion-icon">N</b>
          ) : t === "drive" ? (
            <Triangle size={15} />
          ) : t === "code" ? (
            <GitBranch size={14} />
          ) : (
            <Globe size={14} />
          )}
        </span>
      ))}
    </div>
  );
}
export default function PersonaStudio() {
  const [personas, setPersonas] = useState(initialPersonas);
  const [rooms, setRooms] = useState(initialRooms);
  const [view, setView] = useState("library");
  const [selected, setSelected] = useState(initialPersonas[0]);
  const [room, setRoom] = useState(initialRooms[0]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState(false);
  const [modal, setModal] = useState("");
  const [roomName, setRoomName] = useState("");
  const [members, setMembers] = useState([0, 1]);
  const [mobile, setMobile] = useState(false);
  const [notice, setNotice] = useState("");
  const notify = (s: string) => {
    setNotice(s);
    setTimeout(() => setNotice(""), 3500);
  };
  const navigate = (v: string) => {
    setView(v);
    setMobile(false);
    window.scrollTo(0, 0);
  };
  const openChat = (p: Persona) => {
    setSelected(p);
    navigate("chat");
  };
  const visible = personas
    .filter(
      (p) =>
        (p.name + " " + p.role + " " + p.summary)
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (filter !== "updates" || p.tag),
    )
    .sort((a, b) => (sort ? a.name.localeCompare(b.name) : a.id - b.id));
  return (
    <div className="studio-shell">
      <aside className={cn("sidebar", mobile && "mobile-open")}>
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate("library");
          }}
        >
          <Aperture size={25} />
          <span>
            persona<span className="brand-light">studio</span>
            <span className="brand-dot">.</span>
          </span>
        </a>
        <button className="workspace" onClick={() => setModal("workspace")}>
          <span className="workspace-icon">S</span>
          <span>
            My studio<small>Personal workspace</small>
          </span>
          <ChevronDown size={14} />
        </button>
        <div className="nav-section-label">WORKSPACE</div>
        <nav>
          <button
            className={cn("nav-item", view === "library" && "active")}
            onClick={() => navigate("library")}
          >
            <LayoutGrid />
            Persona library<small>{personas.length}</small>
          </button>
          <button
            className={cn("nav-item", view === "rooms" && "active")}
            onClick={() => navigate("rooms")}
          >
            <MessageCircle />
            Rooms<small>{rooms.length}</small>
          </button>
          <button
            className={cn("nav-item", view === "evolution" && "active")}
            onClick={() => navigate("evolution")}
          >
            <Sparkles />
            Soul evolution<span className="nav-count">3</span>
          </button>
        </nav>
        <div className="nav-section-label recent-label">
          YOUR PERSONAS
          <button
            aria-label="New persona"
            onClick={() => {
              setSelected({
                ...initialPersonas[0],
                id: personas.length,
                name: "",
                role: "",
                summary: "",
                sources: 0,
                tools: [],
                tag: undefined,
              });
              navigate("editor");
            }}
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="sidebar-personas">
          {personas.slice(0, 6).map((p) => (
            <button
              key={p.id}
              onClick={() => openChat(p)}
              className={cn(
                "persona-nav",
                view === "chat" && selected.id === p.id && "active",
              )}
            >
              <Portrait id={p.avatar ?? p.id} size={27} />
              <span>{p.name}</span>
              <i className={p.tag ? "status-dot" : "status-dot muted-dot"} />
            </button>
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
            <button onClick={() => setModal("about")}>
              Meet Persona Studio <ArrowUpRight size={13} />
            </button>
          </div>
          <button className="nav-item" onClick={() => setModal("settings")}>
            <Settings2 />
            Settings
          </button>
          <button className="nav-item" onClick={() => setModal("help")}>
            <HelpCircle />
            Help & getting started
            <ArrowUpRight className="ml-auto" />
          </button>
          <div className="profile">
            <span className="profile-avatar">JD</span>
            <span>
              Jamie Davis<small>Personal account</small>
            </span>
            <button
              aria-label="Account details"
              onClick={() => setModal("workspace")}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div className="flex items-center gap-3">
            <button
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span className="breadcrumb-muted">My studio</span>
            <span className="breadcrumb-slash">/</span>
            <span>
              {view === "library"
                ? "Persona library"
                : view === "chat"
                  ? selected.name
                  : view === "room"
                    ? room.name
                    : view === "editor"
                      ? "Persona editor"
                      : view === "evolution"
                        ? "Soul evolution"
                        : "Rooms"}
            </span>
          </div>
          <div className="topbar-right">
            <span className="local-status">
              <i className="status-dot" />
              All systems in sync
            </span>
            <span className="top-divider" />
            <button
              aria-label="View updates"
              onClick={() => navigate("evolution")}
            >
              <Sparkles size={16} />
            </button>
            <span className="profile-avatar small">JD</span>
          </div>
        </header>
        {(view === "library" || view === "rooms") && (
          <main className="library-content">
            <section className="page-heading">
              <div className="eyebrow">
                <span /> YOUR PERSONAL COLLECTIVE
              </div>
              <div className="heading-row">
                <div>
                  <h1>
                    {view === "library"
                      ? "Good company. Better thinking."
                      : "A meeting of minds."}
                  </h1>
                  <p>
                    {view === "library"
                      ? "Different perspectives. Shared curiosity. A space to think beyond yourself."
                      : "Bring your personas together and see where the conversation takes you."}
                  </p>
                </div>
                <div className="heading-actions">
                  <Button variant="outline" onClick={() => setModal("room")}>
                    <Users data-icon="inline-start" />
                    New room
                  </Button>
                  <Button
                    onClick={() => {
                      setSelected({
                        ...initialPersonas[0],
                        id: personas.length,
                        name: "",
                        role: "",
                        summary: "",
                        sources: 0,
                        tools: [],
                        tag: undefined,
                      });
                      navigate("editor");
                    }}
                  >
                    <Plus data-icon="inline-start" />
                    New persona
                  </Button>
                </div>
              </div>
            </section>
            {view === "library" && (
              <>
                <section className="library-toolbar">
                  <div className="library-tabs">
                    <button
                      className={cn(filter === "all" && "selected")}
                      onClick={() => setFilter("all")}
                    >
                      Your personas <span>{personas.length}</span>
                    </button>
                    <button
                      className={cn(filter === "updates" && "selected")}
                      onClick={() => setFilter("updates")}
                    >
                      With updates <span>2</span>
                    </button>
                  </div>
                  <div className="toolbar-search">
                    <Search size={15} />
                    <input
                      aria-label="Search personas"
                      placeholder="Find a persona..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <kbd>⌘ K</kbd>
                  </div>
                  <button
                    className="sort-button"
                    aria-label="Toggle alphabetical sorting"
                    title="Sort alphabetically"
                    onClick={() => setSort(!sort)}
                  >
                    <ArrowDownUp size={15} />
                    <span>{sort ? "Name" : "Recent"}</span>
                  </button>
                </section>
                <div className="persona-grid">
                  {visible.map((p) => (
                    <article className={cn("persona-card", p.color)} key={p.id}>
                      <div className="card-top">
                        <button
                          aria-label={`Chat with ${p.name}`}
                          onClick={() => openChat(p)}
                        >
                          <Portrait id={p.avatar ?? p.id} size={58} />
                        </button>
                        {p.tag && (
                          <button
                            className="evolution-badge"
                            onClick={() => {
                              setSelected(p);
                              navigate("evolution");
                            }}
                          >
                            <Sparkles size={11} />
                            {p.tag}
                          </button>
                        )}
                        <button
                          className="card-more"
                          aria-label={`Edit ${p.name}`}
                          onClick={() => {
                            setSelected(p);
                            navigate("editor");
                          }}
                        >
                          <MoreHorizontal size={18} />
                        </button>
                      </div>
                      <button
                        className="card-identity"
                        onClick={() => openChat(p)}
                      >
                        <h2>{p.name}</h2>
                        <span>{p.role}</span>
                      </button>
                      <p className="persona-summary">{p.summary}</p>
                      <div className="card-knowledge">
                        <span>
                          <BookOpen size={14} />
                          {p.sources} sources
                        </span>
                        <span className="mini-divider" />
                        <ToolIcons tools={p.tools} />
                      </div>
                      <footer className="card-footer">
                        <span>
                          <Sparkles size={11} /> Evolved{" "}
                          {p.evolved.toLowerCase()}
                        </span>
                        <button
                          onClick={() => openChat(p)}
                          aria-label={`Start chat with ${p.name}`}
                        >
                          <MessageCircle size={14} />
                          <span>Chat</span>
                          <ArrowUpRight size={13} />
                        </button>
                      </footer>
                    </article>
                  ))}
                </div>
                {visible.length === 0 && (
                  <div className="empty-state">
                    <Search />
                    <h3>No personas found</h3>
                    <p>Try a different name or clear your search.</p>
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
                <button
                  className="create-persona-row"
                  onClick={() => {
                    setSelected({
                      ...initialPersonas[0],
                      id: personas.length,
                      name: "",
                      role: "",
                      summary: "",
                      sources: 0,
                      tools: [],
                      tag: undefined,
                    });
                    navigate("editor");
                  }}
                >
                  <span className="add-circle">
                    <Plus size={15} />
                  </span>
                  <span>A new perspective starts with a new persona.</span>
                  <b>
                    Create your own <ArrowRight size={14} />
                  </b>
                </button>
              </>
            )}
            <section className="rooms-section">
              <div className="section-heading">
                <div>
                  <h2>
                    Your rooms <span>{rooms.length}</span>
                  </h2>
                  <p>A few minds are better than one.</p>
                </div>
                <button
                  onClick={() =>
                    view === "rooms" ? setModal("room") : navigate("rooms")
                  }
                >
                  {view === "rooms" ? "New room" : "View all rooms"}
                  <ArrowRight size={14} />
                </button>
              </div>
              <div className="rooms-grid">
                {rooms.map((r, i) => (
                  <button
                    className="room-card"
                    key={i}
                    onClick={() => {
                      setRoom(r);
                      navigate("room");
                    }}
                  >
                    <div className="room-card-main">
                      <span className="room-symbol">
                        <Users size={20} />
                      </span>
                      <div>
                        <h3>
                          {r.name}
                          <ArrowUpRight size={14} />
                        </h3>
                        <p>{r.description}</p>
                      </div>
                    </div>
                    <div className="room-footer">
                      <div className="avatar-stack">
                        {r.members.map((id) => (
                          <Portrait id={id} size={25} key={id} />
                        ))}
                        <span>+ you</span>
                      </div>
                      <span className="room-mode">
                        <span />
                        {r.mode}
                      </span>
                      <small>{r.time}</small>
                    </div>
                  </button>
                ))}
              </div>
            </section>
            <footer className="library-footer">
              <ShieldCheck size={13} />
              <span>Your personas, your knowledge, your space.</span>
              <span className="footer-demo">
                Interactive preview · Mock data
              </span>
            </footer>
          </main>
        )}
        {(view === "chat" || view === "room") && (
          <ChatView
            key={view + selected.id + room.name}
persona={selected}
              personas={personas}
              group={view === "room"}
              room={room}
              onEdit={(p) => { setSelected(p); navigate("editor"); }}
          />
        )}
        {view === "editor" && (
          <PersonaEditor
            persona={selected}
            onCancel={() => navigate("library")}
            onSave={(p) => {
              setPersonas((prev) =>
                prev.some((x) => x.id === p.id)
                  ? prev.map((x) => (x.id === p.id ? p : x))
                  : [...prev, p],
              );
              setSelected(p);
              navigate("library");
              notify("Persona saved to this preview session");
            }}
          />
        )}
        {view === "evolution" && (
          <EvolutionReview persona={selected} onNotify={notify} />
        )}
      </div>
      <Dialog open={!!modal} onOpenChange={(open) => !open && setModal("")}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {modal === "room"
                ? "Make room for new perspectives"
                : modal === "workspace"
                  ? "Your personal studio"
                  : modal === "settings"
                    ? "Studio settings"
                    : modal === "help"
                      ? "A good place to start"
                      : "A little more human."}
            </DialogTitle>
            <DialogDescription>
              {modal === "room"
                ? "Choose a name and invite at least two personas."
                : "Persona Studio · Interactive prototype"}
            </DialogDescription>
          </DialogHeader>
          {modal === "room" ? (
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                const r = {
                  name: roomName.trim(),
                  description: "A fresh space for shared perspectives.",
                  members,
                  time: "Just now",
                  mode: "You direct",
                };
                setRooms([...rooms, r]);
                setRoom(r);
                setRoomName("");
                setModal("");
                navigate("room");
              }}
            >
              <label className="flex flex-col gap-2">
                Room name
                <Input
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="e.g. The next big idea"
                />
              </label>
              <div className="flex flex-col gap-2">
                <span>Invite personas</span>
                {personas.map((p) => (
                  <button
                    type="button"
                    className="member-option"
                    key={p.id}
                    onClick={() =>
                      setMembers((m) =>
                        m.includes(p.id)
                          ? m.filter((id) => id !== p.id)
                          : [...m, p.id],
                      )
                    }
                  >
                    <Portrait id={p.avatar ?? p.id} size={32} />
                    <span>
                      {p.name}
                      <small>{p.role}</small>
                    </span>
                    {members.includes(p.id) && <Check size={17} />}
                  </button>
                ))}
              </div>
              <Button
                disabled={!roomName.trim() || members.length < 2}
                type="submit"
              >
                Create room <ArrowRight />
              </Button>
            </form>
          ) : (
            <div className="dialog-info">
              <Compass size={32} />
              <p>
                {modal === "settings"
                  ? "Dark mode is enabled. All data stays in this preview session; refreshing resets your changes. No external services are connected."
                  : modal === "workspace"
                    ? "Jamie Davis · Personal workspace. Your collective of curious minds, in one quiet place."
                    : modal === "help"
                      ? "Choose a persona to start a conversation. Explore numbered sources, review tool approvals, or create a room to bring several perspectives together."
                      : "AI personas with a point of view, grounded in real knowledge. You decide what they know, what they can do, and how they grow."}
              </p>
              <Button variant="outline" onClick={() => setModal("")}>
                Got it
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {notice && (
        <div className="toast-message" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
    </div>
  );
}

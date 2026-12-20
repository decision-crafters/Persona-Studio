"use client";
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownUp, Plus, Search, Users } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { useStudio } from "@/components/studio-provider";
import { createRoom } from "@/lib/server/actions/rooms";
import { LocalTime } from "@/components/local-time";
import { Portrait } from "@/lib/personas";

/**
 * 002 US1/US5 (FR-001, FR-004): the owner's rooms and the "New room" dialog. A room has a
 * name and 2–5 of the owner's saved personas; the server checks both again.
 */
const MIN = 2;
const MAX = 5;

export function RoomsPage() {
  const id = useId();
  const router = useRouter();
  const { data } = useStudio();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortByName, setSortByName] = useState(false);

  const personas = Object.values(data.personas)
    .filter((p) => p.live)
    .map((p) => p.persona);
  const personaOf = (personaId: string) =>
    data.personas[personaId]?.persona ??
    personas.find((p) => p.id === personaId);

  const rooms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const nameOf = (personaId: string) =>
      data.personas[personaId]?.persona.name ?? "";
    return data.rooms
      .filter((room) => {
        if (!needle) return true;
        const names = room.members.map((id) => nameOf(id)).join(" ");
        return `${room.name} ${names} ${room.lastMessage ?? ""}`
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) =>
        sortByName
          ? a.name.localeCompare(b.name)
          : b.time.localeCompare(a.time),
      );
  }, [data.rooms, data.personas, query, sortByName]);

  if (!data.features?.rooms)
    return (
      <main className="library-content">
        <div className="empty-state">
          <Users />
          <h1>Rooms are off</h1>
          <p>Turn them on in Settings to talk to several personas at once.</p>
          <Link
            href="/settings"
            className={buttonVariants({ variant: "outline" })}
          >
            Open Settings
          </Link>
        </div>
      </main>
    );

  const toggle = (personaId: string, on: boolean) =>
    setChosen((c) =>
      on ? [...c, personaId] : c.filter((x) => x !== personaId),
    );
  const valid =
    name.trim().length > 0 &&
    name.trim().length <= 80 &&
    chosen.length >= MIN &&
    chosen.length <= MAX;

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await createRoom({ name: name.trim(), personaIds: chosen });
      if (!r.ok) return setError(r.error.message);
      setOpen(false);
      router.push(`/rooms/${r.data.roomId}`);
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const modes = new Set(data.rooms.map((r) => r.mode));

  return (
    <main className="library-content rooms-page">
      <div className="section-heading rooms-heading">
        <div>
          <h1>Rooms</h1>
          <p>
            Ask several of your personas at once. Each answers from its own
            knowledge.
          </p>
        </div>
        <div>
          <Button
            type="button"
            onClick={() => {
              setName("");
              setChosen([]);
              setError(null);
              setOpen(true);
            }}
            disabled={personas.length < MIN}
          >
            <Plus aria-hidden /> New room
          </Button>
        </div>
      </div>
      {personas.length < MIN && (
        <p>Create at least {MIN} personas to start a room.</p>
      )}
      {data.rooms.length > 0 && (
        <div className="library-toolbar rooms-toolbar">
          <div className="toolbar-search">
            <Search size={15} />
            <input
              aria-label="Search rooms"
              placeholder="Find a room..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            className="sort-button"
            aria-label={`Sort: ${sortByName ? "Name" : "Recent"}`}
            title="Toggle alphabetical sorting"
            aria-pressed={sortByName}
            onClick={() => setSortByName(!sortByName)}
          >
            <ArrowDownUp size={15} />
            <span>Sort: {sortByName ? "Name" : "Recent"}</span>
          </button>
        </div>
      )}
      {data.rooms.length === 0 ? (
        <p>No rooms yet.</p>
      ) : rooms.length === 0 ? (
        <div className="empty-state">
          <Search />
          <h3>No rooms found</h3>
          <p>Try a different name or clear your search.</p>
          <Button variant="outline" onClick={() => setQuery("")}>
            Clear search
          </Button>
        </div>
      ) : (
        <ul className="rooms-grid" aria-label="Your rooms">
          {rooms.map((room) => (
            <li key={room.id}>
              <Link className="room-card" href={`/rooms/${room.id}`}>
                <div className="room-card-main">
                  <div>
                    <h2>{room.name}</h2>
                    <p className="room-card-preview">
                      {room.lastMessage || "No messages yet."}
                    </p>
                  </div>
                </div>
                <div className="room-footer">
                  <div className="avatar-stack">
                    {room.members.map((memberId) => {
                      const p = personaOf(memberId);
                      return p ? (
                        <Portrait persona={p} key={p.id} size={25} />
                      ) : null;
                    })}
                    <span>+ you</span>
                  </div>
                  {modes.size > 1 && (
                    <span className="room-mode">
                      <span />
                      {room.mode}
                    </span>
                  )}
                  <small>
                    <LocalTime iso={room.time} withDate />
                  </small>
                </div>
                <span className="sr-only">
                  {room.members
                    .map((m) => personaOf(m)?.name ?? "Deleted persona")
                    .join(", ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>New room</DialogTitle>
          <DialogDescription>
            Name the room and choose {MIN} to {MAX} personas.
          </DialogDescription>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <fieldset>
              <legend>
                Members ({chosen.length} of up to {MAX})
              </legend>
              <ul>
                {personas.map((p) => {
                  const checked = chosen.includes(p.id);
                  return (
                    <li key={p.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id={`${id}-member-${p.id}`}
                        checked={checked}
                        disabled={!checked && chosen.length >= MAX}
                        onChange={(e) => toggle(p.id, e.target.checked)}
                      />
                      <label htmlFor={`${id}-member-${p.id}`}>{p.name}</label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          </FieldGroup>
          {error && <p role="alert">{error}</p>}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              disabled={!valid || busy}
              onClick={() => void create()}
            >
              {busy ? "Creating…" : "Create room"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

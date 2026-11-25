"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Users } from "lucide-react";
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

  const personas = Object.values(data.personas)
    .filter((p) => p.live)
    .map((p) => p.persona);
  const names = new Map(personas.map((p) => [p.id, p.name]));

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

  return (
    <main className="library-content">
      <div className="section-heading">
        <div>
          <h1>Rooms</h1>
          <p>
            Ask several of your personas at once. Each answers from its own
            knowledge.
          </p>
        </div>
        {/* Wrapped: `.section-heading > button` is styled for small text buttons. */}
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
      {data.rooms.length === 0 ? (
        <p>No rooms yet.</p>
      ) : (
        <ul className="rooms-grid" aria-label="Your rooms">
          {data.rooms.map((room) => (
            <li key={room.id}>
              <Link className="room-card" href={`/rooms/${room.id}`}>
                <div className="room-card-main">
                  <span className="room-symbol">
                    <Users size={20} aria-hidden />
                  </span>
                  <div>
                    <h2>{room.name}</h2>
                    <p>
                      {room.members
                        .map((m) => names.get(m) ?? "Deleted persona")
                        .join(", ")}
                    </p>
                  </div>
                </div>
                <div className="room-footer">
                  <span className="room-mode">
                    <span />
                    {room.mode}
                  </span>
                  <small>
                    <LocalTime iso={room.time} withDate />
                  </small>
                </div>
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

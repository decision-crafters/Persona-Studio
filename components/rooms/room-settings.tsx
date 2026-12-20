"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { useStudio } from "@/components/studio-provider";
import {
  deleteRoom,
  renameRoom,
  setFacilitator,
  setRoomMembers,
  setRoomUptake,
  setRoundStyle,
} from "@/lib/server/actions/rooms";
import type { UptakeSwitch } from "@/lib/server/rooms/uptake";
import type { RoomReadPreapprovalView } from "@/lib/server/rooms/preapproval";
import { RoomToolPermissions } from "./room-tool-permissions";

/**
 * 002 US5 (FR-002, FR-003): rename the room, choose its 2–5 members, or delete it after a
 * confirmation. Changes are refused while a round runs; deleting removes the room and its
 * conversation, never the personas.
 */
const MIN = 2;
const MAX = 5;

export function RoomSettings({
  roomId,
  name,
  memberIds,
  members,
  uptake,
  uptakeSwitch,
  locked,
  toolPermissions,
  roundStyle,
  facilitatorPersonaId,
}: {
  roomId: string;
  name: string;
  memberIds: string[];
  members: { personaId: string; name: string }[];
  uptake: boolean;
  /** 021: whether the setting is shown, and may be turned on. */
  uptakeSwitch: UptakeSwitch;
  /** True while a round runs. */
  locked: boolean;
  /** 022 FR-023; null or unavailable hides the section. */
  toolPermissions?: RoomReadPreapprovalView | null;
  roundStyle: "independent" | "in_turn";
  facilitatorPersonaId: string | null;
}) {
  const id = useId();
  const router = useRouter();
  const { data } = useStudio();
  const personas = Object.values(data.personas)
    .filter((p) => p.live)
    .map((p) => p.persona);
  const [draftName, setDraftName] = useState(name);
  const [chosen, setChosen] = useState(memberIds);
  // Follow the server's values after a save (the panel stays open).
  const serverKey = `${name}|${memberIds.join(",")}`;
  const [seenKey, setSeenKey] = useState(serverKey);
  if (seenKey !== serverKey) {
    setSeenKey(serverKey);
    setDraftName(name);
    setChosen(memberIds);
  }
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(
    fn: () => Promise<{ ok: true } | { ok: false; error: { message: string } }>,
    done: string,
  ) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.error.message);
      else setNotice(done);
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const sameMembers =
    chosen.length === memberIds.length &&
    chosen.every((p, i) => p === memberIds[i]);
  const validMembers = chosen.length >= MIN && chosen.length <= MAX;

  return (
    <section className="room-settings" aria-labelledby={`${id}-settings`}>
      <h2 id={`${id}-settings`}>Room settings</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col" htmlFor={`${id}-style`}>
          <span>Round style</span>
          <select
            id={`${id}-style`}
            value={roundStyle}
            disabled={locked}
            onChange={(e) =>
              void run(
                () =>
                  setRoundStyle({
                    roomId,
                    style: e.target.value as "independent" | "in_turn",
                  }),
                "Round style saved.",
              )
            }
          >
            <option value="independent">Independent</option>
            <option value="in_turn">In turn</option>
          </select>
        </label>
        <label className="flex flex-col" htmlFor={`${id}-facilitator`}>
          <span>Facilitator</span>
          <select
            id={`${id}-facilitator`}
            value={facilitatorPersonaId ?? ""}
            disabled={locked}
            onChange={(e) =>
              void run(
                () =>
                  setFacilitator({
                    roomId,
                    personaId: e.target.value || null,
                  }),
                "Facilitator saved.",
              )
            }
          >
            <option value="">None</option>
            {members.map((m) => (
              <option key={m.personaId} value={m.personaId}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor={`${id}-name`} className="flex flex-col">
          <small>Name</small>
          <Input
            id={`${id}-name`}
            maxLength={80}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !draftName.trim() || draftName.trim() === name}
          onClick={() =>
            void run(
              () => renameRoom({ roomId, name: draftName.trim() }),
              "Room renamed.",
            )
          }
        >
          Rename
        </Button>
      </div>
      <fieldset disabled={locked}>
        <legend>
          Members ({chosen.length} of {MIN}–{MAX})
          {locked && " · locked while a round runs"}
        </legend>
        <ul>
          {personas.map((p) => {
            const on = chosen.includes(p.id);
            return (
              <li key={p.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id={`${id}-m-${p.id}`}
                  checked={on}
                  disabled={!on && chosen.length >= MAX}
                  onChange={(e) =>
                    setChosen((c) =>
                      e.target.checked
                        ? [...c, p.id]
                        : c.filter((x) => x !== p.id),
                    )
                  }
                />
                <label htmlFor={`${id}-m-${p.id}`}>{p.name}</label>
              </li>
            );
          })}
        </ul>
        <Button
          type="button"
          variant="outline"
          disabled={busy || locked || sameMembers || !validMembers}
          onClick={() =>
            void run(
              () => setRoomMembers({ roomId, personaIds: chosen }),
              "Members saved. New members take part from the next round.",
            )
          }
        >
          Save members
        </Button>
      </fieldset>
      {uptakeSwitch && (
        <div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id={`${id}-uptake`}
              checked={uptake}
              disabled={busy}
              aria-describedby={`${id}-uptake-help`}
              onChange={(e) => {
                const on = e.target.checked;
                void run(
                  () => setRoomUptake({ roomId, on }),
                  `Replies ${on ? "take up what was said" : "no longer say what they take up"} from the next round.`,
                );
              }}
            />
            <label htmlFor={`${id}-uptake`}>
              Replies take up what was said
            </label>
          </div>
          <p id={`${id}-uptake-help`} className="text-sm text-muted-foreground">
            When personas discuss or answer in turn, each opens with which reply
            it responds to and restates its point, and that reply&rsquo;s author
            can correct it. A valid opening shows the form was followed, not
            that the persona understood. Independent answers aren&rsquo;t
            affected.
            {uptakeSwitch === "off-only" &&
              " It is off everywhere for now. Turn it off here too, or this room resumes when it returns."}
          </p>
        </div>
      )}
      {toolPermissions && (
        <RoomToolPermissions roomId={roomId} view={toolPermissions} />
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div
        className="room-danger"
        role="group"
        aria-labelledby={`${id}-danger`}
      >
        <h3 id={`${id}-danger`}>Danger area</h3>
        <p>Deleting a room removes its conversation. The personas stay.</p>
        <Button
          type="button"
          variant="destructive"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          Delete room
        </Button>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            This deletes the room, its conversation, its rounds and its outcome
            revisions. It can&rsquo;t be undone. The personas and their
            knowledge stay as they are.
          </DialogDescription>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await deleteRoom({ roomId, confirm: true });
                setBusy(false);
                if (!r.ok) {
                  setConfirming(false);
                  return setError(r.error.message);
                }
                router.push("/rooms");
                router.refresh();
              }}
            >
              Delete room
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

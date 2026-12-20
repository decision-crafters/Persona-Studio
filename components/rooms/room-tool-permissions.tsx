"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  confirmRoomReadPreapproval,
  removeRoomReadPreapprovalEntry,
  setRoomReadPreapproval,
} from "@/lib/server/actions/rooms";
import type {
  RoomReadPreapprovalView,
  RoomToolPermission,
} from "@/lib/server/rooms/preapproval";
import {
  initialSelection,
  selectionToSend,
} from "@/lib/rooms/preapproval-selection";
import { toolDisplayName } from "@/lib/tool-name";
import {
  PERMISSION_PAUSED,
  personaPermissionWord,
  roomSwitchWord,
  roomToolStateWord,
  toolKindWord,
} from "@/lib/tool-permission-words";

/**
 * 022 US3 (FR-001, FR-012, FR-013, FR-023): "Tool permissions in this room". Every member's
 * tools, each with its own setting and what it does here; the room's switch, its
 * confirmation and removing one entry. It changes no persona's own setting. Hidden while
 * the feature waits for its review.
 */
export function RoomToolPermissions({
  roomId,
  view,
}: {
  roomId: string;
  view: RoomReadPreapprovalView;
}) {
  const id = useId();
  const router = useRouter();
  // Not reset when the list changes: a refused confirmation keeps its message and the
  // owner's ticks (#105 review). A tool new since then is not ticked for them.
  const [picked, setPicked] = useState<string[]>(() =>
    initialSelection(view.entries, view.on),
  );
  const toSend = selectionToSend(picked, view.entries);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showOff, setShowOff] = useState(false);

  if (!view.available || view.permissions.length === 0) return null;

  async function run(
    fn: () => Promise<{ ok: true } | { ok: false; error: { message: string } }>,
    done: string,
  ) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fn();
      // Either way the confirmation is unticked: after a refusal the list may have changed,
      // and the owner confirms what they now see.
      setConfirmed(false);
      if (!r.ok) setError(r.error.message);
      else setNotice(done);
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const { limits } = view;
  const listed = (p: RoomToolPermission) =>
    p.inThisRoom === "no-card" || p.inThisRoom === "needs-review";
  const offering = !view.on || view.needsReview;
  const state = roomSwitchWord(view);
  const visible = view.permissions.filter(
    (p) => showOff || p.inThisRoom !== "off" || p.paused,
  );
  const offCount = view.permissions.filter(
    (p) => p.inThisRoom === "off" && !p.paused,
  ).length;
  const byPersona = new Map<string, RoomToolPermission[]>();
  for (const p of visible) {
    const list = byPersona.get(p.personaId) ?? [];
    list.push(p);
    byPersona.set(p.personaId, list);
  }

  return (
    <section aria-labelledby={`${id}-title`} className="room-tool-permissions">
      <h3 id={`${id}-title`}>Tool permissions in this room</h3>
      <p id={`${id}-help`}>
        Each member&rsquo;s tools and what they do here. Read tools on the
        room&rsquo;s list run without a card in independent rounds you start: at
        most {limits.perRound} a round and {limits.perReply} a reply, with
        requests of at most {limits.argChars} characters. Everything else waits
        for your card. Each persona&rsquo;s own setting doesn&rsquo;t change.
      </p>
      <p role="status">
        Read tools in this room: <strong>{state}</strong>
      </p>
      {[...byPersona.entries()].map(([personaId, tools]) => (
        <div key={personaId} className="room-tool-group">
          <h4>
            {tools[0]?.personaName}{" "}
            <Link href={`/personas/${personaId}/edit?tab=tools`}>
              {tools[0]?.personaName}&rsquo;s tools
            </Link>
          </h4>
          <ul>
            {tools.map((p) => (
              <li key={`${p.personaId}:${p.toolId}`}>
                <p>
                  <strong>{toolDisplayName(p.toolName)}</strong>
                  {" · "}
                  {p.serverName}
                </p>
                <p className="room-tool-meta">
                  {toolKindWord(p.kind)} · its own setting:{" "}
                  {personaPermissionWord(p.personaSetting)} · in this room:{" "}
                  {p.paused
                    ? PERMISSION_PAUSED
                    : roomToolStateWord(p.inThisRoom)}
                </p>
                <details>
                  <summary>Details</summary>
                  <p>
                    Tool id: <code>{p.toolName}</code>
                  </p>
                </details>
                {view.on && listed(p) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          removeRoomReadPreapprovalEntry({
                            roomId,
                            personaId: p.personaId,
                            toolId: p.toolId,
                          }),
                        `${toolDisplayName(p.toolName)} for ${p.personaName} now waits for a card.`,
                      )
                    }
                  >
                    Remove {toolDisplayName(p.toolName)} for {p.personaName}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {offCount > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={showOff}
          onClick={() => setShowOff((v) => !v)}
        >
          {showOff ? "Hide tools that are off" : "Show tools that are off"}
        </Button>
      )}

      {offering && view.entries.length > 0 && (
        <fieldset className="room-tool-choice">
          <legend>
            {view.on
              ? "Confirm the list again"
              : "Choose tools to turn on for this room"}
          </legend>
          <p>
            {view.on
              ? "Tick the tools that may keep running without a card."
              : "Nothing here is on yet. Tick the read tools that may run without a card after you confirm."}
          </p>
          <div className="room-tool-notice" role="note" id={`${id}-warn`}>
            Whatever a member puts in a request is sent to that tool&rsquo;s
            server, and other members&rsquo; words may be in it: up to{" "}
            {limits.perRoundChars.toLocaleString("en")} characters a round.
          </div>
          <ul>
            {view.entries.map((e) => {
              const key = `${e.personaId}:${e.toolId}`;
              return (
                <li key={key}>
                  <input
                    type="checkbox"
                    id={`${id}-e-${key}`}
                    checked={picked.includes(key)}
                    onChange={(ev) =>
                      setPicked((c) =>
                        ev.target.checked
                          ? [...c, key]
                          : c.filter((x) => x !== key),
                      )
                    }
                  />
                  <label htmlFor={`${id}-e-${key}`}>
                    {e.personaName} · {toolDisplayName(e.toolName)} on{" "}
                    {e.serverName} ({e.serverUrl})
                    {e.state === "new" && view.confirmedAt ? " · new" : ""}
                    {e.state === "changed" ? " · changed" : ""}
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="room-tool-confirm">
            <input
              type="checkbox"
              id={`${id}-confirm`}
              checked={confirmed}
              aria-describedby={`${id}-warn`}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <label htmlFor={`${id}-confirm`}>
              I understand, run these without a card
            </label>
          </div>
          <Button
            type="button"
            disabled={busy || !confirmed || toSend.length === 0}
            onClick={() =>
              void run(
                () =>
                  confirmRoomReadPreapproval({
                    roomId,
                    entries: toSend,
                    listVersion: view.listVersion,
                    confirm: true,
                  }),
                "On. The next calls in independent rounds run without a card.",
              )
            }
          >
            {view.on ? "Confirm list" : "Turn on"}
          </Button>
        </fieldset>
      )}

      {view.on && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run(
              () => setRoomReadPreapproval({ roomId, on: false }),
              "Off. The next call waits for a card; calls already sent aren't recalled.",
            )
          }
        >
          Turn off
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

"use client";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import {
  endGrantSession,
  listSessionGrants,
  stopSessionGrant,
} from "@/lib/server/actions/session-grants";
import type { SessionGrantsView } from "@/lib/server/repos/session-grants";

/**
 * 027 T040 (US5; FR-015, FR-016, FR-022): "Allowed in this session" for a chat or a room:
 * each grant's persona, tool, server and calls used of its allowance, when the session ends
 * if nothing happens, **Stop allowing** for one grant and **End session** for all of them.
 * Renders nothing while there is no open session (and so nothing while the gate is off).
 * `refreshKey` changes when the chat or round settles, so a new grant shows at once.
 */
export function SessionGrants({
  where,
  refreshKey,
}: {
  where: { conversationId: string } | { roomId: string };
  refreshKey: string;
}) {
  const [sessions, setSessions] = useState<SessionGrantsView[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const key =
    "roomId" in where ? `r:${where.roomId}` : `c:${where.conversationId}`;
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let live = true;
    void listSessionGrants(
      key.startsWith("r:")
        ? { roomId: key.slice(2) }
        : { conversationId: key.slice(2) },
    ).then((r) => {
      if (live && r.ok) setSessions(r.data.sessions);
    });
    return () => {
      live = false;
    };
  }, [key, refreshKey, reloads]);

  /**
   * Runs one action. A failed or lost answer still frees the buttons, and the list is read
   * again either way: the change may have been saved before the answer was lost (CodeRabbit,
   * #138).
   */
  async function act(
    run: () => Promise<{ ok: boolean; error?: { message: string } }>,
    done: string,
  ) {
    setBusy(true);
    try {
      const r = await run();
      setMessage(
        r.ok ? done : (r.error?.message ?? "That didn't work. Try again."),
      );
    } catch {
      setMessage("That didn't work. Try again.");
    } finally {
      setBusy(false);
      setReloads((n) => n + 1);
    }
  }

  const stop = (id: string, label: string) =>
    act(
      () => stopSessionGrant({ grantId: id }),
      `Stopped allowing ${label}. Its next call gets a card.`,
    );
  const end = () =>
    act(
      () => endGrantSession(where),
      "Session ended. The next call gets a card.",
    );

  const grants = sessions.flatMap((s) => s.grants.map((g) => ({ ...g, s })));
  const endsAt = sessions.find((s) => s.kind === "own")?.endsAt ?? null;
  const run = sessions.some((s) => s.kind === "run");
  return (
    <>
      {/* The announcement outlives the list it was about. */}
      <p className="sr-only" role="status" aria-live="polite">
        {message}
      </p>
      {grants.length > 0 && (
        <section
          className="session-grants"
          aria-label="Allowed in this session"
        >
          <h2 className="flex items-center gap-2">
            <ShieldCheck size={15} aria-hidden />
            Allowed in this session
          </h2>
          <p className="text-muted-foreground">
            These read tools run without a card until their calls are used, you
            stop them, or the session ends.{" "}
            {endsAt ? (
              <>
                The session ends at <LocalTime iso={endsAt} /> if nothing
                happens before then.
              </>
            ) : run ? (
              "A run's grants end with the run."
            ) : (
              "The session stays open while a round runs."
            )}
          </p>
          <ul>
            {grants.map((g) => {
              const label = `${g.toolName} for ${g.personaName}`;
              return (
                <li key={g.id} data-stopped={g.stopped || undefined}>
                  <span>
                    <b>{g.personaName}</b> · {g.toolName} from {g.serverName} ·{" "}
                    {g.callsUsed} of {g.allowance} calls used
                    {g.s.kind === "run" && " · this run"}
                    {g.stopped && " · stopped"}
                  </span>
                  {!g.stopped && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      aria-label={`Stop allowing ${label}`}
                      onClick={() => void stop(g.id, label)}
                    >
                      Stop allowing
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void end()}
          >
            End session
          </Button>
        </section>
      )}
    </>
  );
}

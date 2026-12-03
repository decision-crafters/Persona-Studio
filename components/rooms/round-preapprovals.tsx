import type { RoundReadPreapprovals } from "@/lib/server/rooms/preapproval";

/**
 * 022 US3-1, FR-011: how many of a round's calls ran without a card, of how many allowed,
 * and each one: who, which tool, which server, and exactly what was sent.
 */
export function RoundPreapprovals({ round }: { round: RoundReadPreapprovals }) {
  const n = round.count;
  return (
    <details className="room-turn-label">
      <summary>
        {n} of {round.perRound} lookup{round.perRound === 1 ? "" : "s"} ran
        without a card
      </summary>
      <ul className="flex flex-col gap-1">
        {round.calls.map((c) => (
          <li key={c.id} className="text-sm">
            {c.personaName} · {c.toolName}
            {c.serverName ? ` on ${c.serverName}` : ""}
            {c.status === "failed" ? " · failed" : ""}:{" "}
            <code>{JSON.stringify(c.args)}</code>
          </li>
        ))}
      </ul>
    </details>
  );
}

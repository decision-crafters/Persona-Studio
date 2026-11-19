import { notFound } from "next/navigation";
import { ResearchRunViewer } from "@/components/research/run-view";
import { getDb } from "@/lib/server/db/client";
import { getOwner } from "@/lib/server/require-owner";
import { getPersona } from "@/lib/server/repos/personas";
import { getResearchRunView } from "@/lib/server/runs/research/view";

/** A research run (007 US1, T040): rendered from Postgres; its URL reopens it. */
export default async function ResearchRunPage({
  params,
}: {
  params: Promise<{ personaId: string; runId: string }>;
}) {
  const { personaId, runId } = await params;
  const owner = await getOwner();
  if (!owner) notFound();
  const db = await getDb();
  const run = await getResearchRunView(db, owner.ownerId, runId);
  if (!run || run.personaId !== personaId) notFound();
  const persona = await getPersona(db, owner.ownerId, personaId);
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <ResearchRunViewer run={run} personaName={persona?.name ?? "Persona"} />
    </main>
  );
}

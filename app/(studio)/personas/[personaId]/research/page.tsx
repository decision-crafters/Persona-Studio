import { notFound } from "next/navigation";
import { StartRunForm } from "@/components/research/start-run-form";
import { ResearchList } from "@/components/research/research-list";
import { getDb } from "@/lib/server/db/client";
import { getOwner } from "@/lib/server/require-owner";
import { getPersona } from "@/lib/server/repos/personas";
import {
  listFinderTools,
  listReaderTools,
  listSearchTools,
} from "@/lib/server/runs/engine";
import { listResearchRuns } from "@/lib/server/runs/research/history";

/** Start a research run for this persona (007 US1) and see past runs (US3). Owner only. */
export default async function NewResearchPage({
  params,
}: {
  params: Promise<{ personaId: string }>;
}) {
  const { personaId } = await params;
  const owner = await getOwner();
  if (!owner) notFound();
  const db = await getDb();
  const persona = await getPersona(db, owner.ownerId, personaId);
  if (!persona) notFound();
  const [tools, readers, finders, history] = await Promise.all([
    listSearchTools(db, owner.ownerId, personaId),
    listReaderTools(db, owner.ownerId, personaId),
    listFinderTools(db, owner.ownerId, personaId),
    listResearchRuns(db, owner.ownerId, { personaId }),
  ]);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      <StartRunForm
        personaId={persona.id}
        personaName={persona.name}
        tools={tools}
        readers={readers}
        finders={finders}
      />
      <ResearchList
        personaId={persona.id}
        runs={history.ok ? history.data.runs : []}
      />
    </main>
  );
}

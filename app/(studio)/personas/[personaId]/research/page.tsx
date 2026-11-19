import { notFound } from "next/navigation";
import { StartRunForm } from "@/components/research/start-run-form";
import { getDb } from "@/lib/server/db/client";
import { getOwner } from "@/lib/server/require-owner";
import { getPersona } from "@/lib/server/repos/personas";
import { listSearchTools } from "@/lib/server/runs/engine";

/** Start a research run for this persona (007 US1). Owner only. */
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
  const tools = await listSearchTools(db, owner.ownerId, personaId);
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <StartRunForm
        personaId={persona.id}
        personaName={persona.name}
        tools={tools}
      />
    </main>
  );
}

import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db/client";
import { getOwner } from "@/lib/server/require-owner";
import { listArtifacts } from "@/lib/server/artifacts/service";
import { listPersonas } from "@/lib/server/repos/personas";
import {
  ArtifactsList,
  type ArtifactPersonaOption,
} from "@/components/artifacts/artifacts-list";
import type { ArtifactType } from "@/lib/artifacts/types";

const TYPES = new Set<ArtifactType>([
  "markdown",
  "pdf",
  "write_tool_file",
  "research_brief",
  "book_chapter",
]);

/** Artifacts library (011 US1). The studio layout and this page both require the owner. */
export default async function ArtifactsPage({
  searchParams,
}: {
  searchParams: Promise<{ persona?: string; type?: string }>;
}) {
  const owner = await getOwner();
  if (!owner) redirect("/sign-in");
  const params = await searchParams;
  const type = TYPES.has(params.type as ArtifactType)
    ? (params.type as ArtifactType)
    : undefined;
  const db = await getDb();
  const listed = await listArtifacts(db, owner.ownerId, {
    ...(params.persona ? { personaId: params.persona } : {}),
    ...(type ? { type } : {}),
  });
  const personaRows = await listPersonas(db, owner.ownerId);
  const personas: ArtifactPersonaOption[] = personaRows.map((persona) => ({
    id: persona.id,
    name: persona.name,
    accent: persona.accent,
    avatar: persona.avatar,
  }));
  return (
    <ArtifactsList
      artifacts={listed.ok ? listed.data.artifacts : []}
      personas={personas}
      personaId={params.persona}
      type={type}
    />
  );
}

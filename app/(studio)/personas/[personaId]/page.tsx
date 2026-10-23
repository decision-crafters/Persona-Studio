import { PersonaRedirect } from "@/components/persona-redirect";
export default async function PersonaPage({
  params,
}: {
  params: Promise<{ personaId: string }>;
}) {
  const { personaId } = await params;
  return <PersonaRedirect personaId={personaId} />;
}

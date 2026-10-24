import { StudioEditorRoute } from "@/components/studio-editor-route";
export default async function EditPersonaPage({
  params,
}: {
  params: Promise<{ personaId: string }>;
}) {
  const { personaId } = await params;
  return <StudioEditorRoute personaId={personaId} />;
}

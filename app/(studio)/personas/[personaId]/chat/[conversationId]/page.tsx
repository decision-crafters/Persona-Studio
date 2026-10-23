import { StudioChatRoute } from "@/components/studio-chat-route";
export default async function ConversationPage({
  params,
}: {
  params: Promise<{ personaId: string; conversationId: string }>;
}) {
  const { personaId, conversationId } = await params;
  return (
    <StudioChatRoute personaId={personaId} conversationId={conversationId} />
  );
}

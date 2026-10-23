import { StudioPlaceholder } from "@/components/studio-placeholder";
export default async function RoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  await params;
  return <StudioPlaceholder title="Room conversation" />;
}

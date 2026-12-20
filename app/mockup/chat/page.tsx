import { MockupChat } from "@/components/mockup/chat-home";
import { MockupStudioShell } from "@/components/mockup/studio-shell";

export default function MockupChatPage() {
  return (
    <MockupStudioShell>
      <MockupChat />
    </MockupStudioShell>
  );
}

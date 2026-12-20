import { MockupChat } from "@/components/mockup/chat-home";
import { MockupStudioNav } from "@/components/mockup/studio-nav";

export default function MockupChatPage() {
  return (
    <div className="mock-studio">
      <MockupStudioNav />
      <main className="mock-main">
        <MockupChat />
      </main>
    </div>
  );
}

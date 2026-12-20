import { MockupEditor } from "@/components/mockup/editor";
import { MockupStudioNav } from "@/components/mockup/studio-nav";

export default function MockupEditPage() {
  return (
    <div className="mock-studio">
      <MockupStudioNav />
      <main className="mock-main">
        <MockupEditor />
      </main>
    </div>
  );
}

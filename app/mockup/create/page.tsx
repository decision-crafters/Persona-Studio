import { MockupCreate } from "@/components/mockup/create-flow";
import { MockupStudioNav } from "@/components/mockup/studio-nav";

export default function MockupCreatePage() {
  return (
    <div className="mock-studio">
      <MockupStudioNav />
      <main className="mock-main">
        <MockupCreate />
      </main>
    </div>
  );
}

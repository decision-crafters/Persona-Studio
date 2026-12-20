import { MockupRuns } from "@/components/mockup/runs";
import { MockupStudioNav } from "@/components/mockup/studio-nav";

export default function MockupRunsPage() {
  return (
    <div className="mock-studio">
      <MockupStudioNav />
      <main className="mock-main">
        <MockupRuns />
      </main>
    </div>
  );
}

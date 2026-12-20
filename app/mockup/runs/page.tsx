import { MockupRuns } from "@/components/mockup/runs";
import { MockupStudioNav } from "@/components/mockup/studio-nav";

export default function MockupRunsPage() {
  return (
    <div className="mock-studio">
      <MockupStudioNav />
      <div className="mock-main">
        <MockupRuns />
      </div>
    </div>
  );
}

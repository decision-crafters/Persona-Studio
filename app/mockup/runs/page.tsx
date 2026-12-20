import { MockupRuns } from "@/components/mockup/runs";
import { MockupStudioShell } from "@/components/mockup/studio-shell";

export default function MockupRunsPage() {
  return (
    <MockupStudioShell>
      <MockupRuns />
    </MockupStudioShell>
  );
}

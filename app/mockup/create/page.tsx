import { MockupCreate } from "@/components/mockup/create-flow";
import { MockupStudioShell } from "@/components/mockup/studio-shell";

export default function MockupCreatePage() {
  return (
    <MockupStudioShell>
      <MockupCreate />
    </MockupStudioShell>
  );
}

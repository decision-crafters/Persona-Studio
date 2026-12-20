import { MockupEditor } from "@/components/mockup/editor";
import { MockupStudioShell } from "@/components/mockup/studio-shell";

export default function MockupEditPage() {
  return (
    <MockupStudioShell>
      <MockupEditor />
    </MockupStudioShell>
  );
}

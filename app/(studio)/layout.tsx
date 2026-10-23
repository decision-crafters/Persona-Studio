import { Suspense, type ReactNode } from "react";
import { StudioProvider } from "@/components/studio-provider";
import { StudioShell } from "@/components/studio-shell";
import { mockData } from "@/lib/mock-data";
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <StudioProvider initialData={mockData}>
      <Suspense fallback={<main className="empty-state">Loading studio…</main>}>
        <StudioShell>{children}</StudioShell>
      </Suspense>
    </StudioProvider>
  );
}

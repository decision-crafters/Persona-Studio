import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { StudioProvider } from "@/components/studio-provider";
import { StudioShell } from "@/components/studio-shell";
import { getDeploymentOwnerId } from "@/lib/server/auth";
import { getOwner } from "@/lib/server/require-owner";
import { loadStudioData } from "@/lib/server/studio-data";

export const dynamic = "force-dynamic";

export default async function StudioLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await getDeploymentOwnerId())) redirect("/setup");
  const owner = await getOwner();
  if (!owner) redirect("/sign-in");
  const initialData = await loadStudioData(owner);
  return (
    <StudioProvider initialData={initialData}>
      <Suspense fallback={<main className="empty-state">Loading studio…</main>}>
        <StudioShell>{children}</StudioShell>
      </Suspense>
    </StudioProvider>
  );
}

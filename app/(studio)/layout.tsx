import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { StudioProvider } from "@/components/studio-provider";
import { StudioShell } from "@/components/studio-shell";
import { Skeleton } from "@/components/ui/skeleton";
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
      <Suspense
        fallback={
          <main
            className="loading-skeleton"
            role="status"
            aria-label="Loading studio"
          >
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </main>
        }
      >
        <StudioShell>{children}</StudioShell>
      </Suspense>
    </StudioProvider>
  );
}

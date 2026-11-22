import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db/client";
import { getOwner } from "@/lib/server/require-owner";
import { getArtifactDetail } from "@/lib/server/artifacts/service";
import { ArtifactDetail } from "@/components/artifacts/artifact-detail";

/** One artifact (011 US1). `?version=` opens that immutable version. */
export default async function ArtifactPage({
  params,
  searchParams,
}: {
  params: Promise<{ artifactId: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const owner = await getOwner();
  if (!owner) redirect("/sign-in");
  const { artifactId } = await params;
  const { version } = await searchParams;
  const versionNo = version ? Number(version) : undefined;
  const detail = await getArtifactDetail(await getDb(), owner.ownerId, {
    artifactId,
    ...(Number.isInteger(versionNo) ? { version: versionNo } : {}),
  });
  if (!detail.ok)
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold">Artifact not found</h1>
        <p className="mt-2">
          <Link href="/artifacts">Back to Artifacts</Link>
        </p>
      </div>
    );
  return <ArtifactDetail detail={detail.data} />;
}

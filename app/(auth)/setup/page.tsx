import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getDeploymentOwnerId } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/** First-run owner creation; only reachable while no owner exists (FR-029). */
export default async function SetupPage() {
  if (await getDeploymentOwnerId()) redirect("/sign-in");
  return <AuthForm mode="setup" />;
}

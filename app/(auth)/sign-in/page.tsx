import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getDeploymentOwnerId } from "@/lib/server/auth";
import { getOwner } from "@/lib/server/require-owner";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  if (!(await getDeploymentOwnerId())) redirect("/setup");
  if (await getOwner()) redirect("/studio");
  return <AuthForm mode="sign-in" />;
}

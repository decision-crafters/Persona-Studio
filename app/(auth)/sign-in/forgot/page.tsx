import { redirect } from "next/navigation";
import { ForgotForm } from "@/components/auth/forgot-form";
import { getDeploymentOwnerId } from "@/lib/server/auth";
import { accountEmailStatus } from "@/lib/server/account/config";

export const dynamic = "force-dynamic";

/** 019 US1: ask for a reset link. Only while email reset is available (FR-001). */
export default async function ForgotPage() {
  if (!accountEmailStatus().setUp || !(await getDeploymentOwnerId()))
    redirect("/sign-in");
  return <ForgotForm />;
}

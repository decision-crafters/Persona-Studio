import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetForm } from "@/components/auth/reset-form";
import { getDeploymentOwnerId } from "@/lib/server/auth";
import { accountEmailStatus } from "@/lib/server/account/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** 019 US1: choose a new password. Opening this page changes nothing (FR-005). */
export default async function ResetPage() {
  if (!accountEmailStatus().setUp || !(await getDeploymentOwnerId()))
    redirect("/sign-in");
  return <ResetForm />;
}

import type { Metadata } from "next";
import { getDb } from "@/lib/server/db/client";
import { isDemoEnabled } from "@/lib/server/demo/switch";
import {
  LandingDemo,
  LandingDeploy,
  LandingFeatures,
  LandingFooter,
  LandingHeader,
  LandingHero,
  LandingHowItWorks,
} from "@/components/landing-page";

export const metadata: Metadata = {
  title: "Persona Studio — Grounded conversations with AI personas",
  description:
    "Chat with AI personas grounded in their own documents and web pages. Check source passages, approve persona changes, and self-host on Vercel with Ollama Cloud.",
};

// 016 R10: the Try it button follows the owner's demo switch, read on each request.
export const dynamic = "force-dynamic";

export default async function LandingPage() {
  // The landing page must load even before the database is set up: then no Try it.
  const demo = await getDb()
    .then(isDemoEnabled)
    .catch(() => false);
  return (
    <div className="mx-auto max-w-6xl px-6 sm:px-10">
      <LandingHeader />
      <main>
        <LandingHero demo={demo} />
        <LandingDemo />
        <LandingFeatures />
        <LandingHowItWorks />
        <LandingDeploy />
      </main>
      <LandingFooter />
    </div>
  );
}

import type { Metadata } from "next";
import {
  LandingFeatures,
  LandingFooter,
  LandingHeader,
  LandingHero,
  LandingHowItWorks,
} from "@/components/landing-page";

export const metadata: Metadata = {
  title: "Persona Studio — Grounded conversations, open source",
  description:
    "Chat with AI personas grounded in their own documents and web pages. Check source passages, approve persona changes, and self-host on Vercel with Ollama Cloud. MIT licensed.",
};

export default function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 sm:px-10">
      <LandingHeader />
      <main>
        <LandingHero />
        <LandingFeatures />
        <LandingHowItWorks />
      </main>
      <LandingFooter />
    </div>
  );
}

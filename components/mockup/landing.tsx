import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  LandingDemo,
  LandingFeatures,
  LandingFooter,
  LandingHeader,
  LandingHero,
  LandingHowItWorks,
} from "@/components/landing-page";

export function MockupLanding() {
  return (
    <div className="mock-landing">
      <LandingHeader />
      <main>
        <LandingHero />
        <section className="mock-landing-actions" aria-label="Mockup paths">
          <Link href="/mockup/chat" className={buttonVariants()}>
            Open a sample conversation
          </Link>
          <Link
            href="/mockup/create"
            className={buttonVariants({ variant: "outline" })}
          >
            Start from a talk
          </Link>
        </section>
        <LandingDemo />
        <LandingFeatures />
        <LandingHowItWorks />
      </main>
      <LandingFooter />
    </div>
  );
}

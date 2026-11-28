import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/server/db/client";
import { DEMO_PERSONA } from "@/lib/server/demo/persona";
import { isDemoEnabled } from "@/lib/server/demo/switch";
import { TrySandbox } from "@/components/demo/try-sandbox";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Try it · Persona Studio — Grounded conversations with AI personas",
  description:
    "Chat with a synthetic docs-guide persona: cited answers, honest refusals and an approval card. No sign-up, and nothing is kept.",
};

/**
 * /try (016 US2; contracts/try-page.md): the public sandbox, or a short "isn't
 * available" page when the owner hasn't turned it on (FR-005, FR-013).
 */
export default async function TryPage() {
  if (!(await isDemoEnabled(await getDb())))
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4">
        <h1 className="text-2xl font-medium">
          The demo isn&apos;t available right now
        </h1>
        <p className="text-muted-foreground">
          The owner of this studio hasn&apos;t turned on the public demo.
        </p>
        <Link href="/" className="underline underline-offset-4">
          Back to Persona Studio
        </Link>
      </main>
    );
  return (
    <TrySandbox
      persona={{
        name: DEMO_PERSONA.name,
        role: DEMO_PERSONA.role,
        suggestedQuestions: DEMO_PERSONA.suggestedQuestions,
      }}
    />
  );
}

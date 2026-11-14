"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

/**
 * The owner's Sign out (001 FR-029 follow-up). Better Auth ends the session on the server
 * and clears its cookie. Then the router replaces the page with /sign-in (so Back doesn't
 * return to the studio) and refreshes, dropping cached server data.
 */
export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await authClient.signOut().catch(() => null);
          // A 401 means the session had already ended (another tab, expiry): signed out.
          // Only a real failure (network, server error) keeps the owner here, since the
          // session may still be valid.
          const alreadyEnded = result?.error?.status === 401;
          if (!result || (result.error && !alreadyEnded)) {
            setBusy(false);
            setError("Couldn't sign out. Try again.");
            return;
          }
          router.replace("/sign-in");
          router.refresh();
        }}
      >
        <LogOut />
        {busy ? "Signing out…" : "Sign out"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

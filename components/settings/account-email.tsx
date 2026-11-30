"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { docUrl } from "@/lib/repo-url";
import {
  getAccountEmailStatus,
  sendTestEmail,
} from "@/lib/server/actions/account";
import type { AccountEmailStatus } from "@/lib/server/account/config";

const guide = docUrl(process.env.NEXT_PUBLIC_REPO_URL, "account-recovery.md");

/**
 * Settings → Account: whether password reset by email is available, and a test message
 * (019 US2, FR-016). The recipient is always the owner's stored address.
 */
export function AccountEmail() {
  const [status, setStatus] = useState<AccountEmailStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  useEffect(() => {
    let live = true;
    void getAccountEmailStatus().then((r) => {
      if (!live) return;
      if (r.ok) setStatus(r.data);
      else setMessage({ ok: false, text: r.error.message });
    });
    return () => {
      live = false;
    };
  }, []);

  async function test() {
    setBusy(true);
    setMessage(null);
    const r = await sendTestEmail();
    setBusy(false);
    setMessage(
      r.ok
        ? {
            ok: true,
            text: "Resend accepted the test message. Check your inbox, and your spam folder.",
          }
        : { ok: false, text: r.error.message },
    );
  }

  return (
    <div>
      <h4>Password reset by email</h4>
      {!status && !message && <p>Loading…</p>}
      {status && !status.setUp && (
        <p>
          Not available for this studio. If you forget your password, set a new
          one with the recovery command:{" "}
          {guide ? (
            <a href={guide}>how to get back in</a>
          ) : (
            <>see docs/account-recovery.md</>
          )}
          .
        </p>
      )}
      {status?.setUp && (
        <>
          <p>Email is set up. Messages go only to your sign-in address.</p>
          {status.sharedSender && (
            <p>
              This studio uses Resend&rsquo;s shared sender. It delivers only to
              your Resend account&rsquo;s own address and is meant for testing.
              A verified domain is the dependable choice.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void test()}
          >
            {busy ? "Sending…" : "Send a test message"}
          </Button>
        </>
      )}
      <p
        role={message?.ok === false ? "alert" : "status"}
        className={message?.ok === false ? "text-destructive" : undefined}
      >
        {message?.text}
      </p>
    </div>
  );
}

"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { Switch } from "@/components/ui/switch";
import { setDemoEnabled } from "@/lib/server/actions/settings";

/**
 * Settings → Public demo (016 FR-013; contracts/try-page.md). Off by default. On, anyone
 * can open /try without signing in; it never touches the owner's personas or data.
 */
export function DemoSwitch({
  enabled,
  disabled,
}: {
  enabled: boolean;
  disabled: boolean;
}) {
  const id = useId();
  const [on, setOn] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  async function toggle(next: boolean) {
    setBusy(true);
    setMessage(null);
    const r = await setDemoEnabled({ enabled: next });
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: r.error.message });
    setOn(r.data.demo);
    setMessage({
      ok: true,
      text: r.data.demo
        ? "The public demo is on. Anyone can open /try."
        : "The public demo is off.",
    });
  }

  return (
    <section className="editor-surface" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Public demo</h3>
      <p id={`${id}-help`}>
        Anyone can open <Link href="/try">/try</Link> without signing in. It
        uses scripted replies and synthetic content, never your personas or
        data. One question looks things up on Microsoft Learn after the visitor
        approves it. Limits: 20 messages and 5 lookups per visitor an hour; 500
        messages and 100 lookups a day in total.
      </p>
      <span className="flex items-center gap-2">
        <Switch
          checked={on}
          aria-labelledby={`${id}-switch`}
          aria-describedby={`${id}-help`}
          disabled={disabled || busy}
          onCheckedChange={(next) => void toggle(next)}
        />
        <span id={`${id}-switch`}>
          Show a Try it demo on the public landing page
        </span>
      </span>
      <p role={message?.ok === false ? "alert" : "status"} className="text-sm">
        {message?.text}
      </p>
    </section>
  );
}

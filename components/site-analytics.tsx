"use client";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { allowsAnalytics, scrubAnalyticsEvent } from "@/lib/site-analytics";

/** Vercel Analytics, except where an address can hold a secret (019 FR-007). */
export function SiteAnalytics() {
  const pathname = usePathname();
  if (!allowsAnalytics(pathname)) return null;
  return <Analytics beforeSend={scrubAnalyticsEvent} />;
}

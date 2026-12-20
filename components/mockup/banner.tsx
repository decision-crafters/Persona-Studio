"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MOCK_NAV } from "./fixtures";

export function MockupBanner() {
  const pathname = usePathname();
  const studio = pathname !== "/mockup";
  return (
    <div className="mock-banner">
      <p>
        Mockup with synthetic data. Live studio routes are unchanged.{" "}
        <Link href="/">Back to the live site</Link>
      </p>
      {!studio && (
        <nav aria-label="Mockup screens">
          {MOCK_NAV.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

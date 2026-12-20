"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MOCK_NAV, MOCK_PERSONA } from "./fixtures";
import { useMockDraft } from "./draft";

export function MockupStudioNav() {
  const pathname = usePathname();
  const { name } = useMockDraft();
  return (
    <aside className="mock-sidebar">
      <div className="mock-stack-sm">
        <p className="mock-kicker">Studio</p>
        <h2>{name}</h2>
        <p className="mock-caption">{MOCK_PERSONA.role}</p>
      </div>
      <nav className="mock-nav" aria-label="Mockup studio">
        {MOCK_NAV.filter((item) => item.href !== "/mockup").map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={pathname === item.href ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}

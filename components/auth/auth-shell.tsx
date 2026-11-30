"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { Aperture, ArrowLeft } from "lucide-react";

/** The frame the recovery pages share with sign-in (019). */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link href="/sign-in" className="auth-back">
          <ArrowLeft size={16} aria-hidden /> Back to sign in
        </Link>
      </header>
      <main className="auth-main">{children}</main>
    </div>
  );
}

export function AuthBrand() {
  return (
    <div className="brand">
      <Aperture size={25} aria-hidden />
      <span>
        persona<span className="brand-light">studio</span>
        <span className="brand-dot">.</span>
      </span>
    </div>
  );
}

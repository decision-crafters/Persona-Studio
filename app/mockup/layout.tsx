import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MockupBanner } from "@/components/mockup/banner";
import "./mockup.css";

export const metadata: Metadata = {
  title: "Persona Studio mockup — Grounded conversations with AI personas",
  description:
    "A front-end mockup of Persona Studio. Synthetic data only; live routes are unchanged.",
};

export default function MockupLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mock-root">
      <MockupBanner />
      {children}
    </div>
  );
}

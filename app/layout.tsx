import type { Metadata, Viewport } from "next";
import { SiteAnalytics } from "@/components/site-analytics";
import "./globals.css";

export const metadata: Metadata = {
  // 015 US5 (#194, R24): one tagline, from DESIGN.md Voice.
  title: "Persona Studio — Grounded conversations with AI personas",
  description:
    "A quiet space to think with AI personas grounded in knowledge. Explore different perspectives, shared conversations, and thoughtful evolution.",
  icons: {
    icon: [
      {
        url: "/icon-light-32x32.png",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/icon-dark-32x32.png",
        media: "(prefers-color-scheme: dark)",
      },
      {
        url: "/icon.svg",
        type: "image/svg+xml",
      },
    ],
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#131515",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === "production" && <SiteAnalytics />}
      </body>
    </html>
  );
}

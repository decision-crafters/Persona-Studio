import { withWorkflow } from "workflow/next";

/** @type {import('next').NextConfig} */
export const nextConfig = {
  images: {
    unoptimized: true,
  },
  // Development logs every Server Function call with its arguments by default, which
  // would print secrets the owner enters (OAuth client secrets, header tokens).
  logging: {
    serverFunctions: false,
  },
  // PGlite (local development database) ships WASM and must not be bundled.
  serverExternalPackages: [
    "@electric-sql/pglite",
    "@electric-sql/pglite-pgvector",
  ],
  // 009 S4 (FR-012): no framing, no MIME sniffing, no full URLs in cross-site referrers.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // 019 (FR-007): this page's address can hold a reset token. Later rules win.
      {
        source: "/sign-in/reset",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

// 007 (research R1): the durable run engine adds its runtime routes under
// /.well-known/workflow/ (contracts/http-routes.md "Workflow runtime routes").
export default withWorkflow(nextConfig);

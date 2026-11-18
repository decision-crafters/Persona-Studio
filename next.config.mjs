/** @type {import('next').NextConfig} */
const nextConfig = {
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
    ];
  },
};

export default nextConfig;

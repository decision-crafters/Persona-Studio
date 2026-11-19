import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // 009 K4: server and app code log only through lib/server/log.ts (redacting).
    files: ["lib/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
    rules: { "no-console": "error" },
  },
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "drizzle/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
      // 007: the workflow engine's generated bundles and local data.
      ".workflow-vitest/**",
      ".workflow-data/**",
      "app/.well-known/**",
      ".swc/**",
    ],
  },
];

export default config;

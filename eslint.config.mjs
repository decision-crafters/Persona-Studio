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
    // 016 R11 (threat rows DM3, DM7): the public demo sandbox can't reach owner data or
    // the test mock model. lib/server/demo/switch.ts alone reads the demo setting.
    files: ["lib/server/demo/**/*.ts", "app/api/demo/**/*.ts"],
    ignores: ["lib/server/demo/switch.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/lib/server/repos/*",
                "@/lib/server/chat/*",
                "@/lib/server/rooms/*",
                "@/lib/server/runs/*",
                "@/lib/server/schedules/*",
                "@/lib/server/knowledge-service",
                "@/lib/server/memory-service",
                "@/lib/server/tool-service",
                "@/lib/server/persona-service",
                "@/lib/server/settings-service",
                "@/lib/server/studio-data",
                "@/lib/server/mcp/policy",
                "@/lib/server/ai/mock-model",
                "@/lib/server/auth",
                "@/lib/server/require-owner",
                "ai/test",
                "../repos/*",
                "../chat/*",
                "../rooms/*",
                "../runs/*",
                "../schedules/*",
                "../knowledge-service",
                "../memory-service",
                "../tool-service",
                "../persona-service",
                "../settings-service",
                "../studio-data",
                "../mcp/policy",
                "../ai/mock-model",
                "../auth",
                "../require-owner",
              ],
              message:
                "The demo sandbox imports nothing owner-scoped (016 R11). Only lib/server/demo/switch.ts reads the demo setting.",
            },
          ],
        },
      ],
    },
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
